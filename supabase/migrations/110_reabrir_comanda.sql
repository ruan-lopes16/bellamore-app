-- 110_reabrir_comanda.sql
-- Reabrir (editar) comanda fechada com troca de dia e ajustes no mês atual (spec 2026-12-17).
-- editar_comanda_v3 = retrato antes → editar_comanda_v2 (109, intacta) → move datas → retrato
-- depois → pares de ajuste (receita_ajustes e comissoes.alteracao_id) + histórico (comanda_alteracoes).
--   - Mudança de valor: o mês do atendimento (ou do fechamento, para extra) fica com o valor de antes
--     (−diferença na data dele) e o mês atual recebe a diferença (+diferença agora). Comissão: os
--     triggers 075/085 continuam acertando a linha original; o par por profissional/percentual devolve
--     o mês dela (status igual ao da original) e lança a diferença agora (pendente).
--   - Troca de dia: atendimento anda com a mesma duração; comanda e comissões pendentes andam o mesmo
--     número de dias (Brasília); fechada_original_at guarda a hora real do 1º fechamento.
--   - simular = true: faz tudo e aborta com SQLSTATE BM001 e o resumo em JSON (nada fica gravado).
-- Substitui a versão da #178 (reabrir_comanda, que apagava tudo; nunca aplicada).
-- Idempotente. Aplicar depois da 109.
--
-- Rollback:
--   drop function if exists public.editar_comanda_v3(jsonb);
--   drop function if exists public.comanda_registrar_ajustes(uuid, jsonb, jsonb);
--   drop function if exists public.comanda_mover_datas(uuid, jsonb);
--   drop function if exists public.comanda_estado_ajuste(uuid);
--   drop function if exists public.comanda_v3_guarda(uuid);
--   delete from public.comissoes where alteracao_id is not null;
--   alter table public.comissoes drop constraint if exists comissoes_origem;
--   alter table public.comissoes add constraint comissoes_origem check (agendamento_id is not null or comanda_item_id is not null);
--   alter table public.comissoes drop column if exists alteracao_id, drop column if exists ajuste_descricao;
--   drop table if exists public.receita_ajustes; drop table if exists public.comanda_alteracoes;
--   alter table public.comandas drop column if exists fechada_original_at;
--   notify pgrst, 'reload schema';

drop function if exists public.reabrir_comanda(uuid, uuid);

-- ── Esquema ──────────────────────────────────────────────────
alter table public.comandas add column if not exists fechada_original_at timestamptz;

create table if not exists public.comanda_alteracoes (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  comanda_id   uuid not null references public.comandas(id) on delete cascade,
  feita_por    uuid references public.users(id) on delete set null,
  feita_em     timestamptz not null default now(),
  total_antes  numeric(10,2) not null,
  total_depois numeric(10,2) not null,
  mudancas     jsonb not null default '[]'::jsonb
);
create index if not exists comanda_alteracoes_comanda_idx on public.comanda_alteracoes (comanda_id, feita_em);
alter table public.comanda_alteracoes enable row level security;
drop policy if exists "comanda_alteracoes: ve quem ve a comanda" on public.comanda_alteracoes;
create policy "comanda_alteracoes: ve quem ve a comanda" on public.comanda_alteracoes for select
  using (exists (select 1 from public.comandas c where c.id = comanda_alteracoes.comanda_id));
grant select on public.comanda_alteracoes to authenticated;

create table if not exists public.receita_ajustes (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  comanda_id      uuid references public.comandas(id) on delete set null,
  alteracao_id    uuid not null references public.comanda_alteracoes(id) on delete cascade,
  alvo_tipo       text not null check (alvo_tipo in ('atendimento', 'extra')),
  alvo_id         uuid not null,
  profissional_id uuid,
  valor           numeric(10,2) not null check (valor <> 0),
  data_ref        timestamptz not null,
  created_at      timestamptz not null default now()
);
create index if not exists receita_ajustes_empresa_data_idx on public.receita_ajustes (empresa_id, data_ref);
alter table public.receita_ajustes enable row level security;
drop policy if exists "receita_ajustes: ver" on public.receita_ajustes;
create policy "receita_ajustes: ver" on public.receita_ajustes for select
  using (empresa_id in (select minha_empresas())
         and (profissional_id = auth.uid()
              or tem_permissao(empresa_id, 'financeiro.ver')
              or tem_permissao(empresa_id, 'comissoes.ver_todas')));
grant select on public.receita_ajustes to authenticated;

alter table public.comissoes
  add column if not exists alteracao_id uuid references public.comanda_alteracoes(id) on delete cascade,
  add column if not exists ajuste_descricao text;
alter table public.comissoes drop constraint if exists comissoes_origem;
alter table public.comissoes add constraint comissoes_origem
  check (agendamento_id is not null or comanda_item_id is not null or alteracao_id is not null);

-- ── Funções internas (só dentro da editar_comanda_v3) ───────────
/** Recusa fora da v3: a chave app.comanda_v3 (local à transação) tem o id da comanda. */
create or replace function public.comanda_v3_guarda(p_comanda uuid)
returns void language plpgsql stable set search_path = public as $$
begin
  if coalesce(current_setting('app.comanda_v3', true), '') <> coalesce(p_comanda::text, '-') then
    raise exception 'Use a edição da comanda.' using errcode = '42501';
  end if;
end;
$$;

/**
 * Retrato da comanda: datas dos atendimentos, receita por atendimento/extra (líquida do desconto
 * rateado; sessão de pacote = 0) e comissões (sem as de ajuste) por alvo/profissional/percentual.
 */
create or replace function public.comanda_estado_ajuste(p_comanda uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
begin
  perform public.comanda_v3_guarda(p_comanda);
  select jsonb_build_object(
    'fechada_at', c.fechada_at,
    'total', round(c.valor_total - coalesce(c.desconto, 0), 2),
    'datas', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.data_hora_inicio,
                                          'descricao', coalesce(s.nome, 'Atendimento')) order by a.id)
        from agendamentos a left join servicos s on s.id = a.servico_id
       where a.comanda_id = p_comanda), '[]'::jsonb),
    'receita', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.alvo_tipo, x.alvo_id) from (
        select 'atendimento'::text as alvo_tipo, a.id as alvo_id, a.profissional_id,
               coalesce(s.nome, 'Atendimento') as descricao, a.data_hora_inicio as data,
               case when a.pacote_cliente_id is null
                    then round(a.valor - coalesce(a.desconto_rateado, 0), 2) else 0 end as valor
          from agendamentos a left join servicos s on s.id = a.servico_id
         where a.comanda_id = p_comanda
        union all
        select 'extra', ci.id, ci.profissional_id, ci.descricao, c.fechada_at,
               round(round(ci.valor_unit * ci.quantidade, 2) - coalesce(ci.desconto_rateado, 0), 2)
          from comanda_itens ci
         where ci.comanda_id = p_comanda and ci.tipo = 'servico') x), '[]'::jsonb),
    'comissao', coalesce((
      select jsonb_agg(to_jsonb(y) order by y.alvo_tipo, y.alvo_id, y.profissional_id) from (
        select case when cm.agendamento_id is not null then 'atendimento' else 'extra' end as alvo_tipo,
               coalesce(cm.agendamento_id, cm.comanda_item_id) as alvo_id,
               cm.profissional_id, cm.percentual,
               sum(cm.valor_servico) as base,
               min(cm.created_at) as data,
               bool_and(cm.status::text = 'pago') as pago
          from comissoes cm
         where cm.alteracao_id is null
           and (cm.agendamento_id in (select a.id from agendamentos a where a.comanda_id = p_comanda)
                or cm.comanda_item_id in (select ci.id from comanda_itens ci where ci.comanda_id = p_comanda))
         group by 1, 2, 3, 4) y), '[]'::jsonb))
    into v
    from comandas c where c.id = p_comanda;
  return v;
end;
$$;

/** Troca de dia: `p_ats` = atendimentos do payload; só os com `data_hora_inicio` diferente andam. */
create or replace function public.comanda_mover_datas(p_comanda uuid, p_ats jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r            record;
  v_novo       timestamptz;
  v_dias       int;
  v_min_antes  timestamptz;
  v_min_depois timestamptz;
  v_mudou      boolean := false;
begin
  perform public.comanda_v3_guarda(p_comanda);
  select min(a.data_hora_inicio) into v_min_antes from agendamentos a where a.comanda_id = p_comanda;
  for r in
    select a.id, a.data_hora_inicio, a.data_hora_fim, x.j->>'data_hora_inicio' as novo
      from jsonb_array_elements(coalesce(p_ats, '[]'::jsonb)) as x(j)
      join agendamentos a on a.id = nullif(x.j->>'agendamento_id', '')::uuid and a.comanda_id = p_comanda
     where nullif(x.j->>'data_hora_inicio', '') is not null
     order by a.id
     for update of a
  loop
    v_novo := r.novo::timestamptz;
    continue when v_novo = r.data_hora_inicio;
    update agendamentos
       set data_hora_inicio = v_novo,
           data_hora_fim = v_novo + (r.data_hora_fim - r.data_hora_inicio)
     where id = r.id;
    v_dias := (v_novo at time zone 'America/Sao_Paulo')::date - (r.data_hora_inicio at time zone 'America/Sao_Paulo')::date;
    if v_dias <> 0 then
      update comissoes set created_at = created_at + make_interval(days => v_dias)
       where agendamento_id = r.id and status::text = 'pendente' and alteracao_id is null;
    end if;
    v_mudou := true;
  end loop;
  if not v_mudou then
    return;
  end if;

  select min(a.data_hora_inicio) into v_min_depois from agendamentos a where a.comanda_id = p_comanda;
  v_dias := (v_min_depois at time zone 'America/Sao_Paulo')::date - (v_min_antes at time zone 'America/Sao_Paulo')::date;
  if v_dias <> 0 then
    update comandas
       set fechada_original_at = coalesce(fechada_original_at, fechada_at),
           fechada_at = fechada_at + make_interval(days => v_dias)
     where id = p_comanda;
    update comissoes set created_at = created_at + make_interval(days => v_dias)
     where comanda_item_id in (select ci.id from comanda_itens ci where ci.comanda_id = p_comanda)
       and status::text = 'pendente' and alteracao_id is null;
  end if;
end;
$$;

/** Compara os retratos, grava o histórico e os pares de ajuste. Devolve o id da alteração ou null. */
create or replace function public.comanda_registrar_ajustes(p_comanda uuid, p_antes jsonb, p_depois jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_emp    uuid;
  v_alt    uuid;
  v_mud    jsonb := '[]'::jsonb;
  v_rec    jsonb := '[]'::jsonb;
  v_agora  timestamptz := now();
  v_rotulo text;
  r        record;
begin
  perform public.comanda_v3_guarda(p_comanda);
  select empresa_id into v_emp from comandas where id = p_comanda;
  v_rotulo := 'Ajuste da comanda de ' || to_char(
    coalesce((p_antes->>'fechada_at')::timestamptz, v_agora) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY');

  -- Datas
  select coalesce(jsonb_agg(jsonb_build_object('tipo', 'data', 'alvo', 'atendimento', 'id', d.id,
           'descricao', d.descricao, 'antes', a.inicio, 'depois', d.inicio) order by d.id), '[]'::jsonb)
    into v_mud
    from jsonb_to_recordset(p_depois->'datas') as d(id uuid, inicio timestamptz, descricao text)
    join jsonb_to_recordset(p_antes->'datas') as a(id uuid, inicio timestamptz) on a.id = d.id
   where a.inicio is distinct from d.inicio;

  -- Valores (receita)
  for r in
    with a as (select * from jsonb_to_recordset(p_antes->'receita')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, descricao text, data timestamptz, valor numeric)),
         d as (select * from jsonb_to_recordset(p_depois->'receita')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, descricao text, data timestamptz, valor numeric))
    select coalesce(d.alvo_tipo, a.alvo_tipo) as alvo_tipo, coalesce(d.alvo_id, a.alvo_id) as alvo_id,
           coalesce(d.profissional_id, a.profissional_id) as profissional_id,
           coalesce(d.descricao, a.descricao) as descricao, coalesce(d.data, a.data) as data,
           coalesce(a.valor, 0) as antes, coalesce(d.valor, 0) as depois
      from a full join d on d.alvo_tipo = a.alvo_tipo and d.alvo_id = a.alvo_id
     where abs(coalesce(d.valor, 0) - coalesce(a.valor, 0)) >= 0.005
     order by 1, 2
  loop
    v_mud := v_mud || jsonb_build_array(jsonb_build_object('tipo', 'valor', 'alvo', r.alvo_tipo, 'id', r.alvo_id,
               'descricao', r.descricao, 'antes', r.antes, 'depois', r.depois));
    v_rec := v_rec || jsonb_build_array(to_jsonb(r));
  end loop;

  if jsonb_array_length(v_mud) = 0 then
    return null;
  end if;

  insert into comanda_alteracoes (empresa_id, comanda_id, feita_por, feita_em, total_antes, total_depois, mudancas)
  values (v_emp, p_comanda, auth.uid(), v_agora,
          coalesce((p_antes->>'total')::numeric, 0), coalesce((p_depois->>'total')::numeric, 0), v_mud)
  returning id into v_alt;

  -- Receita: −d na data do alvo (o mês dele volta ao valor de antes), +d agora.
  insert into receita_ajustes (empresa_id, comanda_id, alteracao_id, alvo_tipo, alvo_id, profissional_id, valor, data_ref)
  select v_emp, p_comanda, v_alt, x.alvo_tipo, x.alvo_id, x.profissional_id, s.valor, s.data_ref
    from jsonb_to_recordset(v_rec) as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, data timestamptz, antes numeric, depois numeric)
    cross join lateral (values (round(x.antes - x.depois, 2), x.data), (round(x.depois - x.antes, 2), v_agora)) as s(valor, data_ref);

  -- Comissão: par por alvo/profissional/percentual em que a base mudou.
  for r in
    with a as (select * from jsonb_to_recordset(p_antes->'comissao')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, percentual numeric, base numeric, data timestamptz, pago boolean)),
         d as (select * from jsonb_to_recordset(p_depois->'comissao')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, percentual numeric, base numeric, data timestamptz, pago boolean))
    select coalesce(d.profissional_id, a.profissional_id) as profissional_id,
           coalesce(d.percentual, a.percentual) as percentual,
           coalesce(d.data, a.data) as data,
           coalesce(a.pago, false) as pago,
           round(coalesce(d.base, 0) - coalesce(a.base, 0), 2) as dif
      from a full join d
        on d.alvo_tipo = a.alvo_tipo and d.alvo_id = a.alvo_id
       and d.profissional_id = a.profissional_id and d.percentual = a.percentual
     where abs(coalesce(d.base, 0) - coalesce(a.base, 0)) >= 0.005
  loop
    insert into comissoes (empresa_id, profissional_id, valor_servico, percentual, status, created_at, alteracao_id, ajuste_descricao)
    values (v_emp, r.profissional_id, -r.dif, r.percentual,
            (case when r.pago then 'pago' else 'pendente' end)::comissao_status, r.data, v_alt, v_rotulo),
           (v_emp, r.profissional_id, r.dif, r.percentual, 'pendente'::comissao_status, v_agora, v_alt, v_rotulo);
  end loop;

  return v_alt;
end;
$$;

-- ── Função chamada pela tela ─────────────────────────────────
create or replace function public.editar_comanda_v3(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_empresa uuid;
  v_comanda uuid;
  v_antes   jsonb;
  v_depois  jsonb;
  v_alt     uuid;
  v_resumo  jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Dados da comanda inválidos.';
  end if;
  v_empresa := nullif(p->>'empresa_id', '')::uuid;
  v_comanda := nullif(p->>'comanda_id', '')::uuid;
  if v_empresa is null or v_comanda is null then
    raise exception 'Dados da comanda inválidos.';
  end if;
  if not tem_permissao(v_empresa, 'comanda.editar_fechada') then
    raise exception 'Você não tem permissão para editar comanda fechada.' using errcode = '42501';
  end if;
  -- A v2 repete todas as conferências (visibilidade, status, empresa) antes de gravar.
  perform pg_advisory_xact_lock(hashtextextended('comanda_v3:' || v_comanda::text, 0));
  perform set_config('app.comanda_v3', v_comanda::text, true);

  v_antes := public.comanda_estado_ajuste(v_comanda);
  if v_antes is null then
    raise exception 'Comanda não encontrada.';
  end if;
  perform public.editar_comanda_v2(p);
  perform public.comanda_mover_datas(v_comanda, p->'atendimentos');
  v_depois := public.comanda_estado_ajuste(v_comanda);
  v_alt := public.comanda_registrar_ajustes(v_comanda, v_antes, v_depois);

  if coalesce((p->>'simular')::boolean, false) then
    select jsonb_build_object(
      'mudancas', coalesce((select ca.mudancas from public.comanda_alteracoes ca where ca.id = v_alt), '[]'::jsonb),
      'total_antes', coalesce((v_antes->>'total')::numeric, 0),
      'total_depois', coalesce((v_depois->>'total')::numeric, 0),
      'comissoes', coalesce((
        select jsonb_agg(jsonb_build_object('profissional_id', x.profissional_id, 'nome', x.nome, 'valor', x.valor)
                         order by x.nome)
          from (select cm.profissional_id, coalesce(u.nome, 'Profissional') as nome, sum(cm.valor_comissao) as valor
                  from public.comissoes cm left join public.users u on u.id = cm.profissional_id
                 where cm.alteracao_id = v_alt and cm.status::text = 'pendente' and cm.valor_comissao <> 0
                   and cm.created_at >= now()
                 group by cm.profissional_id, u.nome) x), '[]'::jsonb))
      into v_resumo;
    raise exception '%', v_resumo::text using errcode = 'BM001';
  end if;

  perform set_config('app.comanda_v3', '', true);
  return v_alt;
end;
$$;

revoke all on function public.comanda_v3_guarda(uuid) from public, anon;
revoke all on function public.comanda_estado_ajuste(uuid) from public, anon;
revoke all on function public.comanda_mover_datas(uuid, jsonb) from public, anon;
revoke all on function public.comanda_registrar_ajustes(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.editar_comanda_v3(jsonb) from public, anon;
grant execute on function public.comanda_v3_guarda(uuid) to authenticated;
grant execute on function public.comanda_estado_ajuste(uuid) to authenticated;
grant execute on function public.comanda_mover_datas(uuid, jsonb) to authenticated;
grant execute on function public.comanda_registrar_ajustes(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.editar_comanda_v3(jsonb) to authenticated;

notify pgrst, 'reload schema';
