-- ============================================================
-- MIGRATION 115 — Observações de atendimento por cliente e procedimento
--
-- POR QUÊ: o que a profissional precisa lembrar de cada cliente (tintura, tempo de ação, mapping dos
--   cílios, sobrancelha crescendo de um lado) não tinha lugar próprio nem chegava no aviso do horário.
--
-- O QUE FAZ
--   - observacao_modelos: quais campos cada categoria e cada serviço têm. Sem linha, valem os campos
--     prontos de shared/observacoes.ts.
--   - observacoes_cliente (uma por cliente e serviço) e observacoes_cliente_historico (o que mudou).
--   - salvar_observacao_cliente e salvar_modelo_observacao: único caminho de escrita. Conferem
--     permissão, empresa e se a linha mudou desde que a tela abriu.
--   - empresas.aviso_antecedencia_min e aviso_com_observacao: só a dona altera (trigger da 083).
--   - Mudar o horário do atendimento libera um aviso novo para o horário novo.
--   - notificacoes.agendamento_id: tocar no aviso do sino abre o atendimento.
--   - Bucket privado `observacoes` para as fotos: <empresa>/<cliente>/<arquivo>.
--
-- Ler: quem já vê a cliente. Anotar: "clientes.editar". Montar campos: "servicos.gerenciar".
--
-- EXECUTE NO SUPABASE SQL EDITOR (migrations manuais; NÃO usar supabase db push). Idempotente.
-- Aplicar depois da 114. Sem ela, as telas escondem as observações e o aviso segue como antes.
--
-- ROLLBACK (apaga as observações):
--   drop trigger if exists trg_agendamento_novo_aviso on public.agendamentos;
--   drop function if exists public.fn_agendamento_novo_aviso();
--   drop policy if exists "observacoes: ver foto" on storage.objects;
--   drop policy if exists "observacoes: enviar foto" on storage.objects;
--   drop policy if exists "observacoes: apagar foto" on storage.objects;
--   drop function if exists public.pode_foto_observacao(text, boolean);
--   drop function if exists public.salvar_observacao_cliente(uuid, uuid, jsonb, jsonb, jsonb, timestamptz);
--   drop function if exists public.salvar_modelo_observacao(uuid, text, uuid, uuid, jsonb, uuid, timestamptz);
--   drop table if exists public.observacoes_cliente_historico, public.observacoes_cliente, public.observacao_modelos;
--   drop function if exists public.pode_ver_cliente(uuid);
--   alter table public.notificacoes drop column if exists agendamento_id;
--   alter table public.empresas drop column if exists aviso_antecedencia_min, drop column if exists aviso_com_observacao;
--   notify pgrst, 'reload schema';
--   (o bucket `observacoes` se apaga pelo painel do Storage, depois de esvaziado)
-- ============================================================

-- ── 1. Quem vê a cliente (mesma regra da policy "clientes: membro ve", 083) ──
create or replace function public.pode_ver_cliente(p_cliente uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.clientes c
     where c.id = p_cliente
       and c.empresa_id in (select minha_empresas())
       and (
         public.tem_permissao(c.empresa_id, 'clientes.ver_todas')
         or c.criado_por = auth.uid()
         or exists (select 1 from public.agendamentos a
                     where a.cliente_id = c.id and a.profissional_id = auth.uid())
       )
  );
$$;
revoke all on function public.pode_ver_cliente(uuid) from public, anon;
grant execute on function public.pode_ver_cliente(uuid) to authenticated;

-- ── 2. Tabelas ────────────────────────────────────────────────
create table if not exists public.observacao_modelos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  categoria      text,
  categoria_id   uuid references public.categorias_servico(id) on delete cascade,
  servico_id     uuid references public.servicos(id) on delete cascade,
  usa_servico_id uuid references public.servicos(id) on delete set null,
  campos         jsonb not null default '[]'::jsonb,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references public.users(id) on delete set null,
  constraint observacao_modelos_um_alvo check (num_nonnulls(categoria, categoria_id, servico_id) = 1),
  constraint observacao_modelos_usa_outro check (usa_servico_id is null or (servico_id is not null and usa_servico_id <> servico_id)),
  constraint observacao_modelos_campos_lista check (jsonb_typeof(campos) = 'array')
);
create unique index if not exists observacao_modelos_categoria_uniq    on public.observacao_modelos (empresa_id, categoria)    where categoria is not null;
create unique index if not exists observacao_modelos_categoria_id_uniq on public.observacao_modelos (empresa_id, categoria_id) where categoria_id is not null;
create unique index if not exists observacao_modelos_servico_uniq      on public.observacao_modelos (empresa_id, servico_id)   where servico_id is not null;

create table if not exists public.observacoes_cliente (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  cliente_id     uuid not null references public.clientes(id) on delete cascade,
  servico_id     uuid not null references public.servicos(id) on delete cascade,
  valores        jsonb not null default '{}'::jsonb,
  andamento      jsonb not null default '[]'::jsonb,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references public.users(id) on delete set null,
  constraint observacoes_cliente_uma_por_servico unique (cliente_id, servico_id),
  constraint observacoes_cliente_formato check (jsonb_typeof(valores) = 'object' and jsonb_typeof(andamento) = 'array')
);
create index if not exists idx_observacoes_cliente_empresa on public.observacoes_cliente (empresa_id);

create table if not exists public.observacoes_cliente_historico (
  id            uuid primary key default gen_random_uuid(),
  observacao_id uuid not null references public.observacoes_cliente(id) on delete cascade,
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  em            timestamptz not null default now(),
  por           uuid references public.users(id) on delete set null,
  mudancas      jsonb not null default '[]'::jsonb
);
create index if not exists idx_observacoes_historico on public.observacoes_cliente_historico (observacao_id, em desc);

-- Só leitura pela API: as escritas passam pelas funções da seção 3.
alter table public.observacao_modelos            enable row level security;
alter table public.observacoes_cliente           enable row level security;
alter table public.observacoes_cliente_historico enable row level security;
revoke all on public.observacao_modelos, public.observacoes_cliente, public.observacoes_cliente_historico from anon;
revoke insert, update, delete, truncate on public.observacao_modelos, public.observacoes_cliente, public.observacoes_cliente_historico from authenticated;
grant select on public.observacao_modelos, public.observacoes_cliente, public.observacoes_cliente_historico to authenticated;

drop policy if exists "observacao_modelos: membro ve" on public.observacao_modelos;
create policy "observacao_modelos: membro ve" on public.observacao_modelos for select
  using (empresa_id in (select minha_empresas()));
drop policy if exists "observacoes_cliente: quem ve a cliente" on public.observacoes_cliente;
create policy "observacoes_cliente: quem ve a cliente" on public.observacoes_cliente for select
  using (empresa_id in (select minha_empresas()) and public.pode_ver_cliente(cliente_id));
drop policy if exists "observacoes_historico: quem ve a observacao" on public.observacoes_cliente_historico;
create policy "observacoes_historico: quem ve a observacao" on public.observacoes_cliente_historico for select
  using (exists (select 1 from public.observacoes_cliente o where o.id = observacao_id));

-- ── 3. Escrita ────────────────────────────────────────────────
/*
 * Grava a observação e o que mudou, juntas. Serviço ligado a outro grava na observação do outro.
 * p_base = atualizado_em que a tela abriu (null = ainda não existia). Se a linha mudou nesse meio
 * tempo, recusa em vez de sobrescrever.
 */
create or replace function public.salvar_observacao_cliente(
  p_cliente uuid, p_servico uuid, p_valores jsonb, p_andamento jsonb, p_mudancas jsonb,
  p_base timestamptz default null
) returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  v_empresa uuid;
  v_servico uuid;
  v_id      uuid;
  v_em      timestamptz;
  v_agora   timestamptz := clock_timestamp();
begin
  select empresa_id into v_empresa from public.clientes where id = p_cliente;
  if v_empresa is null or not public.pode_ver_cliente(p_cliente)
     or not public.tem_permissao(v_empresa, 'clientes.editar') then
    raise exception 'Você não tem permissão para anotar observações desta cliente.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.servicos where id = p_servico and empresa_id = v_empresa) then
    raise exception 'Este serviço não é da empresa da cliente.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_valores) is distinct from 'object' or jsonb_typeof(p_andamento) is distinct from 'array'
     or jsonb_typeof(p_mudancas) is distinct from 'array' or jsonb_array_length(p_mudancas) = 0 then
    raise exception 'Não há nada para salvar nesta observação.' using errcode = '22023';
  end if;
  if octet_length(p_valores::text) + octet_length(p_andamento::text) > 20000 or octet_length(p_mudancas::text) > 20000 then
    raise exception 'A observação ficou longa demais. Encurte os textos e salve de novo.' using errcode = '22023';
  end if;

  select coalesce((select m.usa_servico_id from public.observacao_modelos m
                    where m.empresa_id = v_empresa and m.servico_id = p_servico), p_servico) into v_servico;

  select id, atualizado_em into v_id, v_em from public.observacoes_cliente
   where cliente_id = p_cliente and servico_id = v_servico for update;
  if v_em is distinct from p_base then
    raise exception 'Esta observação mudou em outro aparelho. Feche e abra de novo para ver como está.' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.observacoes_cliente (empresa_id, cliente_id, servico_id, valores, andamento, criado_em, atualizado_em, atualizado_por)
    values (v_empresa, p_cliente, v_servico, p_valores, p_andamento, v_agora, v_agora, auth.uid())
    on conflict (cliente_id, servico_id) do nothing
    returning id into v_id;
    if v_id is null then
      raise exception 'Esta observação mudou em outro aparelho. Feche e abra de novo para ver como está.' using errcode = 'P0001';
    end if;
  else
    update public.observacoes_cliente
       set valores = p_valores, andamento = p_andamento, atualizado_em = v_agora, atualizado_por = auth.uid()
     where id = v_id;
  end if;

  insert into public.observacoes_cliente_historico (observacao_id, empresa_id, em, por, mudancas)
  values (v_id, v_empresa, v_agora, auth.uid(), p_mudancas);
  return v_agora;
end;
$$;
revoke all on function public.salvar_observacao_cliente(uuid, uuid, jsonb, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.salvar_observacao_cliente(uuid, uuid, jsonb, jsonb, jsonb, timestamptz) to authenticated;

/*
 * Grava os campos de UM alvo (categoria fixa, categoria personalizada ou serviço). p_usa só vale para
 * serviço. Ligação de um nível só: não se liga a quem já está ligado, nem liga quem já é usado.
 */
create or replace function public.salvar_modelo_observacao(
  p_empresa uuid, p_categoria text, p_categoria_id uuid, p_servico uuid, p_campos jsonb,
  p_usa uuid default null, p_base timestamptz default null
) returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  v_id    uuid;
  v_em    timestamptz;
  v_agora timestamptz := clock_timestamp();
begin
  if not public.tem_permissao(p_empresa, 'servicos.gerenciar') then
    raise exception 'Você não tem permissão para mudar os campos das observações.' using errcode = '42501';
  end if;
  if num_nonnulls(p_categoria, p_categoria_id, p_servico) <> 1 then
    raise exception 'Escolha uma categoria ou um serviço.' using errcode = '22023';
  end if;
  if (p_categoria_id is not null and not exists (select 1 from public.categorias_servico where id = p_categoria_id and empresa_id = p_empresa))
     or (p_servico is not null and not exists (select 1 from public.servicos where id = p_servico and empresa_id = p_empresa))
     or (p_usa is not null and not exists (select 1 from public.servicos where id = p_usa and empresa_id = p_empresa)) then
    raise exception 'Este serviço ou categoria não é da sua empresa.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_campos) is distinct from 'array' or jsonb_array_length(p_campos) > 40 or octet_length(p_campos::text) > 20000 then
    raise exception 'São campos demais para uma observação. Remova alguns e salve de novo.' using errcode = '22023';
  end if;

  -- Uma mudança de campos por vez na empresa: a regra de um nível só depende de outras linhas.
  perform pg_advisory_xact_lock(hashtextextended('observacao_modelos:' || p_empresa::text, 0));
  if p_usa is not null and (
       p_servico is null or p_usa = p_servico
       or exists (select 1 from public.observacao_modelos where empresa_id = p_empresa and servico_id = p_usa and usa_servico_id is not null)
       or exists (select 1 from public.observacao_modelos where empresa_id = p_empresa and usa_servico_id = p_servico)) then
    raise exception 'Escolha um serviço que tenha observação própria.' using errcode = '22023';
  end if;

  select id, atualizado_em into v_id, v_em from public.observacao_modelos
   where empresa_id = p_empresa
     and categoria is not distinct from p_categoria
     and categoria_id is not distinct from p_categoria_id
     and servico_id is not distinct from p_servico
   for update;
  if v_em is distinct from p_base then
    raise exception 'Os campos mudaram em outro aparelho. Recarregue a tela para ver como estão.' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.observacao_modelos (empresa_id, categoria, categoria_id, servico_id, usa_servico_id, campos, atualizado_em, atualizado_por)
    values (p_empresa, p_categoria, p_categoria_id, p_servico, p_usa, p_campos, v_agora, auth.uid());
  else
    update public.observacao_modelos
       set campos = p_campos, usa_servico_id = p_usa, atualizado_em = v_agora, atualizado_por = auth.uid()
     where id = v_id;
  end if;
  return v_agora;
end;
$$;
revoke all on function public.salvar_modelo_observacao(uuid, text, uuid, uuid, jsonb, uuid, timestamptz) from public, anon;
grant execute on function public.salvar_modelo_observacao(uuid, text, uuid, uuid, jsonb, uuid, timestamptz) to authenticated;

-- ── 4. Aviso antes do horário ─────────────────────────────────
alter table public.empresas
  add column if not exists aviso_antecedencia_min smallint not null default 30,
  add column if not exists aviso_com_observacao   boolean  not null default true;
alter table public.empresas drop constraint if exists empresas_aviso_antecedencia_check;
alter table public.empresas add constraint empresas_aviso_antecedencia_check
  check (aviso_antecedencia_min in (15, 30, 60, 120));

-- `lembrete_30min_em` guarda quando o aviso saiu, seja qual for a antecedência. Remarcado para outro
-- horário, o atendimento precisa de um aviso novo.
create or replace function public.fn_agendamento_novo_aviso()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.lembrete_30min_em := null;
  return new;
end;
$$;
drop trigger if exists trg_agendamento_novo_aviso on public.agendamentos;
create trigger trg_agendamento_novo_aviso
  before update of data_hora_inicio on public.agendamentos
  for each row
  when (new.data_hora_inicio is distinct from old.data_hora_inicio and old.lembrete_30min_em is not null)
  execute function public.fn_agendamento_novo_aviso();

alter table public.notificacoes
  add column if not exists agendamento_id uuid references public.agendamentos(id) on delete set null;
create index if not exists notificacoes_agendamento_idx on public.notificacoes (agendamento_id) where agendamento_id is not null;

-- ── 5. Fotos ──────────────────────────────────────────────────
insert into storage.buckets (id, name, public) values ('observacoes', 'observacoes', false)
on conflict (id) do update set public = false;

-- Caminho: <empresa>/<cliente>/<arquivo>. Fora desse formato ninguém lê nem grava.
create or replace function public.pode_foto_observacao(p_nome text, p_gravar boolean)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  v text[] := regexp_match(p_nome, '^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/[^/]+$');
begin
  if v is null then return false; end if;
  return exists (select 1 from public.clientes where id = v[2]::uuid and empresa_id = v[1]::uuid)
     and public.pode_ver_cliente(v[2]::uuid)
     and (not p_gravar or public.tem_permissao(v[1]::uuid, 'clientes.editar'));
end;
$$;
revoke all on function public.pode_foto_observacao(text, boolean) from public, anon;
grant execute on function public.pode_foto_observacao(text, boolean) to authenticated;

drop policy if exists "observacoes: ver foto" on storage.objects;
create policy "observacoes: ver foto" on storage.objects for select to authenticated
  using (bucket_id = 'observacoes' and public.pode_foto_observacao(name, false));
drop policy if exists "observacoes: enviar foto" on storage.objects;
create policy "observacoes: enviar foto" on storage.objects for insert to authenticated
  with check (bucket_id = 'observacoes' and public.pode_foto_observacao(name, true));
drop policy if exists "observacoes: apagar foto" on storage.objects;
create policy "observacoes: apagar foto" on storage.objects for delete to authenticated
  using (bucket_id = 'observacoes' and public.pode_foto_observacao(name, true));

notify pgrst, 'reload schema';
