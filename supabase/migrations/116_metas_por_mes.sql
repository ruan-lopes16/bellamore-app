-- ============================================================
-- MIGRATION 116 — Meta de faturamento por mês
--
-- POR QUÊ: a meta do estúdio era uma só (empresas.meta_mensal), igual em dezembro e em fevereiro.
--
-- O QUE FAZ
--   - metas_mensais: a meta de um mês específico. Mês sem linha usa a meta geral, que continua em
--     empresas.meta_mensal.
--   - salvar_metas_mensais: grava vários meses de uma vez (tudo ou nada); valor nulo tira a meta do mês.
--
-- Ler: quem já vê o Financeiro. Gravar: só a dona, como a meta geral.
--
-- EXECUTE NO SUPABASE SQL EDITOR (migrations manuais; NÃO usar supabase db push). Idempotente.
-- Sem ela, as telas mostram só a meta geral.
--
-- ROLLBACK (apaga as metas por mês; a geral fica):
--   drop function if exists public.salvar_metas_mensais(uuid, jsonb);
--   drop table if exists public.metas_mensais;
--   notify pgrst, 'reload schema';
-- ============================================================

create table if not exists public.metas_mensais (
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  mes           date not null,
  valor         numeric(12,2) not null,
  atualizado_em timestamptz not null default now(),
  primary key (empresa_id, mes),
  constraint metas_mensais_dia_primeiro check (extract(day from mes) = 1),
  constraint metas_mensais_valor_positivo check (valor > 0)
);

alter table public.metas_mensais enable row level security;

drop policy if exists "metas_mensais: ver" on public.metas_mensais;
create policy "metas_mensais: ver" on public.metas_mensais for select
  using (public.tem_permissao(empresa_id, 'financeiro.ver'));

drop policy if exists "metas_mensais: dona grava" on public.metas_mensais;
create policy "metas_mensais: dona grava" on public.metas_mensais for all
  using (public.eh_dona_da_empresa(empresa_id))
  with check (public.eh_dona_da_empresa(empresa_id));

revoke all on public.metas_mensais from anon;
grant select, insert, update, delete on public.metas_mensais to authenticated;

-- p_metas: {"2027-01": 45000, "2027-02": null}
create or replace function public.salvar_metas_mensais(p_empresa uuid, p_metas jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.eh_dona_da_empresa(p_empresa) then
    raise exception 'Só a dona do estúdio pode mudar as metas.' using errcode = '42501';
  end if;

  delete from public.metas_mensais m
   using jsonb_each_text(p_metas) x
   where m.empresa_id = p_empresa and m.mes = (x.key || '-01')::date and x.value is null;

  insert into public.metas_mensais (empresa_id, mes, valor)
  select p_empresa, (x.key || '-01')::date, x.value::numeric
    from jsonb_each_text(p_metas) x
   where x.value is not null
  on conflict (empresa_id, mes) do update set valor = excluded.valor, atualizado_em = now();
end;
$$;
revoke all on function public.salvar_metas_mensais(uuid, jsonb) from public, anon;
grant execute on function public.salvar_metas_mensais(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
