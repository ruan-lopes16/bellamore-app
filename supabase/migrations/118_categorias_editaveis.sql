-- ============================================================
-- Migration 118: categorias de serviço todas editáveis
-- Aplicar no Supabase SQL Editor depois da 117. Pode rodar de novo.
-- ------------------------------------------------------------
-- As categorias que eram fixas no código (cílios, sobrancelhas...) viram SUGESTÕES: cada empresa tem só
-- as que escolheu ou criou, todas em categorias_servico, com editar e excluir.
--
-- 1. categorias_servico.origem guarda de qual sugestão a categoria veio. É o que mantém os campos prontos
--    das observações (115) mesmo que a pessoa troque o nome, a cor ou o ícone.
-- 2. As categorias fixas em uso viram linhas da empresa; serviços e campos das observações vão junto.
--    'outros' não é categoria: continua sendo o serviço sem categoria.
-- 3. Serviço gravado com a chave antiga (app ainda não atualizado, ou sugestão escolhida no cadastro)
--    cria a categoria da empresa e já fica ligado a ela.
-- 4. Categoria com serviços não pode ser excluída.
-- ============================================================

alter table public.categorias_servico add column if not exists origem text;
alter table public.categorias_servico drop constraint if exists categorias_servico_origem_check;
alter table public.categorias_servico add constraint categorias_servico_origem_check
  check (origem in ('cilios', 'sobrancelhas', 'depilacao', 'unhas', 'pele', 'dermaplaning', 'maquiagem'));
create unique index if not exists categorias_servico_empresa_origem_uniq
  on public.categorias_servico (empresa_id, origem) where origem is not null;

/*
 * Id da categoria da empresa que corresponde à sugestão, criando se ainda não existe. Nome e cor iguais
 * aos de shared/categorias.ts (conferido em teste). Chave desconhecida ou 'outros': null.
 * Sem security definer: quem não pode gerenciar serviços continua barrado pela RLS.
 */
create or replace function public.fn_categoria_da_sugestao(p_empresa uuid, p_chave text)
returns uuid
language plpgsql set search_path = public
as $$
declare
  v_id   uuid;
  v_nome text;
  v_cor  text;
begin
  select s.nome, s.cor into v_nome, v_cor
    from (values
      ('cilios',       'Cílios',       '#4F46E5'),
      ('sobrancelhas', 'Sobrancelhas', '#7C3AED'),
      ('depilacao',    'Depilação',    '#D4608A'),
      ('unhas',        'Unhas',        '#B45309'),
      ('pele',         'Pele',         '#0D7E5F'),
      ('dermaplaning', 'Dermaplaning', '#0891B2'),
      ('maquiagem',    'Maquiagem',    '#C026D3')
    ) as s(chave, nome, cor)
   where s.chave = p_chave;
  if v_nome is null then return null; end if;

  select id into v_id from public.categorias_servico
   where empresa_id = p_empresa and (origem = p_chave or lower(nome) = lower(v_nome))
   order by (origem = p_chave) desc nulls last limit 1;
  if v_id is null then
    insert into public.categorias_servico (empresa_id, nome, cor, icone, origem)
    values (p_empresa, v_nome, v_cor, p_chave, p_chave)
    on conflict do nothing
    returning id into v_id;
    -- Outra gravação criou a mesma categoria neste instante.
    if v_id is null then
      select id into v_id from public.categorias_servico
       where empresa_id = p_empresa and (origem = p_chave or lower(nome) = lower(v_nome)) limit 1;
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.fn_categoria_da_sugestao(uuid, text) from public, anon;
grant execute on function public.fn_categoria_da_sugestao(uuid, text) to authenticated, service_role;

create or replace function public.fn_servico_categoria_da_empresa()
returns trigger
language plpgsql set search_path = public
as $$
declare
  v_id uuid;
begin
  v_id := public.fn_categoria_da_sugestao(new.empresa_id, new.categoria);
  if v_id is not null then
    new.categoria := null;
    new.categoria_id := v_id;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_servico_categoria_da_empresa on public.servicos;
create trigger trg_servico_categoria_da_empresa
  before insert or update of categoria, categoria_id on public.servicos
  for each row when (new.categoria is not null and new.categoria <> 'outros' and new.categoria_id is null)
  execute function public.fn_servico_categoria_da_empresa();

-- ── Conversão do que já existe ────────────────────────────────
-- Mesma transação: categorias, serviços e campos das observações mudam juntos.
do $$
declare
  r    record;
  v_id uuid;
begin
  for r in
    select distinct empresa_id, categoria from (
      select empresa_id, categoria from public.servicos where categoria is not null and categoria_id is null
      union
      select empresa_id, categoria from public.observacao_modelos where categoria is not null
    ) usadas
    where categoria in ('cilios', 'sobrancelhas', 'depilacao', 'unhas', 'pele', 'dermaplaning', 'maquiagem')
  loop
    v_id := public.fn_categoria_da_sugestao(r.empresa_id, r.categoria);
    -- Categoria que a empresa já tinha criado com o mesmo nome passa a valer como a da sugestão.
    update public.categorias_servico c set origem = r.categoria
     where c.id = v_id and c.origem is null
       and not exists (select 1 from public.categorias_servico o where o.empresa_id = r.empresa_id and o.origem = r.categoria);
    update public.servicos set categoria = null, categoria_id = v_id
     where empresa_id = r.empresa_id and categoria = r.categoria and categoria_id is null;
    update public.observacao_modelos m set categoria = null, categoria_id = v_id
     where m.empresa_id = r.empresa_id and m.categoria = r.categoria
       and not exists (select 1 from public.observacao_modelos x where x.empresa_id = r.empresa_id and x.categoria_id = v_id);
  end loop;
end;
$$;

-- ── Excluir ───────────────────────────────────────────────────
create or replace function public.fn_categoria_com_servicos()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_n integer;
begin
  -- Excluir a empresa leva as categorias junto: a linha da empresa já saiu quando isto roda.
  if not exists (select 1 from public.empresas where id = old.empresa_id) then return old; end if;
  select count(*) into v_n from public.servicos where categoria_id = old.id;
  if v_n > 0 then
    raise exception 'Esta categoria tem % e não pode ser excluída. Passe % para outra categoria antes.',
      case when v_n = 1 then '1 serviço' else v_n || ' serviços' end,
      case when v_n = 1 then 'o serviço' else 'os serviços' end using errcode = 'P0001';
  end if;
  return old;
end;
$$;
revoke all on function public.fn_categoria_com_servicos() from public, anon, authenticated;
drop trigger if exists trg_categoria_com_servicos on public.categorias_servico;
create trigger trg_categoria_com_servicos
  before delete on public.categorias_servico
  for each row execute function public.fn_categoria_com_servicos();

notify pgrst, 'reload schema';
