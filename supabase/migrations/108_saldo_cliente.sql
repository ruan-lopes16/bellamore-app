-- 108_saldo_cliente.sql
-- Saldo da cliente (spec docs/specs/2026-12-11-saldo-cliente.md). Pagamento adiantado vira crédito
-- livre; a comanda usa o saldo como forma de pagamento ('saldo', migration 107); um trigger em
-- pagamentos grava o uso (FIFO pelo crédito que vence antes) e recusa se faltar saldo.

-- (1) Configuração da empresa
alter table public.empresas
  add column if not exists saldo_expira_ativo boolean not null default false,
  add column if not exists saldo_validade_dias integer;
do $$ begin
  alter table public.empresas add constraint empresas_saldo_validade_check
    check (saldo_validade_dias is null or saldo_validade_dias > 0);
exception when duplicate_object then null; end $$;

-- (1b) Guarda de `empresas` (083): quem não é a dona só muda colunas taxa_*. As colunas do saldo
-- seguem a mesma regra (gestora com a permissão config.taxas pode configurá-las).
create or replace function public.fn_empresas_nao_dona_so_taxas()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_taxas text[];
begin
  -- Sem sessão (service role, cron, SQL Editor) e a dona: livres.
  if auth.uid() is null or public.eh_dona_da_empresa(old.id) then
    return new;
  end if;
  select coalesce(array_agg(k), '{}'::text[]) into v_taxas
    from jsonb_object_keys(to_jsonb(new)) as k
    where k like 'taxa\_%' or k in ('saldo_expira_ativo', 'saldo_validade_dias');
  if (to_jsonb(new) - v_taxas) is distinct from (to_jsonb(old) - v_taxas) then
    raise exception 'Só a dona altera os dados da empresa; as taxas dependem da permissão "Editar taxas"'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- (2) Extrato
create table if not exists public.saldo_movimentos (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id),
  cliente_id            uuid not null references public.clientes(id),
  tipo                  text not null,
  valor                 numeric(10,2) not null,
  credito_id            uuid references public.saldo_movimentos(id),
  pagamento_id          uuid references public.pagamentos(id) on delete cascade,
  metodo                text,
  parcelas              integer not null default 1,
  bandeira              text,
  maquininha_id         uuid,
  taxa_perc             numeric,
  valor_liquido         numeric(10,2),
  pago_em               timestamptz,
  expira_em             timestamptz,
  agendamento_origem_id uuid references public.agendamentos(id) on delete set null,
  observacao            text,
  created_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  constraint saldo_mov_tipo_check  check (tipo in ('credito', 'uso', 'ajuste')),
  constraint saldo_mov_valor_check check (valor > 0),
  constraint saldo_mov_metodo_check check (metodo is null or metodo in ('dinheiro', 'pix', 'credito', 'debito')),
  constraint saldo_mov_campos_check check (
       (tipo = 'credito' and credito_id is null and pagamento_id is null and pago_em is not null)
    or (tipo = 'uso'     and credito_id is not null and pagamento_id is not null)
    or (tipo = 'ajuste'  and credito_id is not null and pagamento_id is null))
);
create index if not exists saldo_mov_cliente_idx  on public.saldo_movimentos (cliente_id, tipo);
create index if not exists saldo_mov_credito_idx  on public.saldo_movimentos (credito_id);
create index if not exists saldo_mov_empresa_data on public.saldo_movimentos (empresa_id, pago_em, created_at);

alter table public.saldo_movimentos enable row level security;
grant select, insert on public.saldo_movimentos to authenticated;

drop policy if exists "saldo_movimentos: membro ve" on public.saldo_movimentos;
create policy "saldo_movimentos: membro ve" on public.saldo_movimentos
  for select using (empresa_id in (select minha_empresas()));

drop policy if exists "saldo_movimentos: membro lanca credito" on public.saldo_movimentos;
create policy "saldo_movimentos: membro lanca credito" on public.saldo_movimentos
  for insert with check (
    tipo = 'credito'
    and empresa_id in (select minha_empresas())
    and created_by = auth.uid()
    and exists (select 1 from public.clientes c where c.id = cliente_id and c.empresa_id = saldo_movimentos.empresa_id));

-- A policy de ajuste confere o crédito de origem por uma função (security definer): consultar a
-- própria tabela dentro da policy dá "infinite recursion detected in policy".
create or replace function public.saldo_credito_confere(p_credito uuid, p_empresa uuid, p_cliente uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from saldo_movimentos c
                  where c.id = p_credito and c.tipo = 'credito'
                    and c.empresa_id = p_empresa and c.cliente_id = p_cliente);
$$;
grant execute on function public.saldo_credito_confere(uuid, uuid, uuid) to authenticated;

drop policy if exists "saldo_movimentos: gestora ajusta" on public.saldo_movimentos;
create policy "saldo_movimentos: gestora ajusta" on public.saldo_movimentos
  for insert with check (
    tipo = 'ajuste'
    and is_gestor_ou_owner(empresa_id)
    and public.saldo_credito_confere(credito_id, empresa_id, cliente_id));
-- Teto do ajuste: não pode tirar mais do que resta do crédito (trava o crédito: ajuste e uso não correm juntos).
create or replace function public.fn_saldo_ajuste_teto()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_restante numeric;
begin
  if new.tipo <> 'ajuste' then return new; end if;
  perform 1 from saldo_movimentos where id = new.credito_id and tipo = 'credito' for update;
  select c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0)
    into v_restante from saldo_movimentos c where c.id = new.credito_id and c.tipo = 'credito';
  if v_restante is null or new.valor > v_restante then
    raise exception 'O valor não pode passar do que resta deste crédito.';
  end if;
  return new;
end $$;

drop trigger if exists trg_saldo_ajuste_teto on public.saldo_movimentos;
create trigger trg_saldo_ajuste_teto
  before insert on public.saldo_movimentos
  for each row execute function public.fn_saldo_ajuste_teto();

-- Sem update/delete: correção é por 'ajuste'; uso só pelo trigger (security definer).

-- (3) Leitura: créditos com o restante de cada um
create or replace function public.saldo_creditos_cliente(p_cliente uuid)
returns table (credito_id uuid, valor numeric, restante numeric, pago_em timestamptz, expira_em timestamptz, vencido boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.valor,
         c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0),
         c.pago_em, c.expira_em,
         (c.expira_em is not null and c.expira_em <= now())
    from saldo_movimentos c
   where c.tipo = 'credito' and c.cliente_id = p_cliente
     and c.empresa_id in (select minha_empresas())
   order by c.expira_em nulls last, c.pago_em, c.id;
$$;

create or replace function public.saldo_disponivel_cliente(p_cliente uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(restante), 0) from public.saldo_creditos_cliente(p_cliente)
   where not vencido and restante > 0;
$$;

create or replace function public.saldo_clientes_em_aberto(p_empresa uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0), 0)), 0)
    from saldo_movimentos c
   where c.tipo = 'credito' and c.empresa_id = p_empresa
     and p_empresa in (select minha_empresas())
     and (c.expira_em is null or c.expira_em > now());
$$;
grant execute on function public.saldo_creditos_cliente(uuid), public.saldo_disponivel_cliente(uuid),
  public.saldo_clientes_em_aberto(uuid) to authenticated;

-- (4) Uso: trigger em pagamentos
create or replace function public.fn_saldo_uso_pagamento()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cliente uuid;
  v_falta   numeric;
  v_quando  timestamptz;
  v_parte   numeric;
  r         record;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.metodo::text = 'saldo' then
    delete from saldo_movimentos where pagamento_id = old.id;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  -- Só pagamento efetivado consome saldo (o padrão da coluna é 'pendente'; as RPCs da comanda gravam 'pago').
  if new.metodo::text <> 'saldo' or new.valor <= 0 or new.status::text is distinct from 'pago' then return new; end if;

  if new.comanda_id is null or new.venda_id is not null then
    raise exception 'O saldo da cliente só pode ser usado na comanda.';
  end if;
  select clientes_id into v_cliente from comandas where id = new.comanda_id;
  if v_cliente is null then
    raise exception 'Para usar saldo, escolha uma cliente cadastrada.';
  end if;

  -- Trava os créditos da cliente: duas comandas ao mesmo tempo não gastam o mesmo saldo.
  perform 1 from saldo_movimentos
   where cliente_id = v_cliente and empresa_id = new.empresa_id and tipo = 'credito'
   order by id for update;

  -- Validade vista na data do pagamento: reeditar uma comanda antiga não falha por crédito vencido depois.
  v_quando := coalesce(new.created_at, now());
  v_falta := new.valor;
  for r in
    select c.id,
           c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0) as restante
      from saldo_movimentos c
     where c.tipo = 'credito' and c.cliente_id = v_cliente and c.empresa_id = new.empresa_id
       and (c.expira_em is null or c.expira_em > v_quando)
     order by c.expira_em nulls last, c.pago_em, c.id
  loop
    exit when v_falta <= 0.005;
    continue when r.restante <= 0;
    v_parte := least(r.restante, v_falta);
    insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, credito_id, pagamento_id, created_at, created_by)
    values (new.empresa_id, v_cliente, 'uso', v_parte, r.id, new.id, v_quando, auth.uid());
    v_falta := v_falta - v_parte;
  end loop;

  if v_falta > 0.005 then
    raise exception 'Saldo da cliente insuficiente: faltam R$ %.', replace(to_char(v_falta, 'FM999999990.00'), '.', ',');
  end if;
  return new;
end $$;

drop trigger if exists trg_saldo_uso_pagamento on public.pagamentos;
create trigger trg_saldo_uso_pagamento
  after insert or update of metodo, valor, comanda_id, status or delete on public.pagamentos
  for each row execute function public.fn_saldo_uso_pagamento();

-- (5) RPCs da comanda aceitam o método 'saldo' (patch só da lista de métodos, sem reescrever).
do $$
declare
  f      text;
  v_def  text;
  v_novo text;
begin
  foreach f in array array['public.fechar_comanda(jsonb)', 'public.editar_comanda(jsonb)', 'public.editar_comanda_v2(jsonb)'] loop
    if to_regprocedure(f) is null then continue; end if;
    v_def := pg_get_functiondef(to_regprocedure(f));
    if position('''cortesia'', ''saldo'')' in v_def) > 0 then continue; end if;
    v_novo := replace(v_def, '''debito'', ''cortesia'')', '''debito'', ''cortesia'', ''saldo'')');
    if v_novo = v_def then
      raise exception '108: lista de métodos não encontrada em %', f;
    end if;
    execute v_novo;
  end loop;
end $$;
