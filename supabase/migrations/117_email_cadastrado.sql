-- ============================================================
-- MIGRATION 117 — Conferir se o e-mail tem conta antes de enviar o link de senha
--
-- POR QUÊ: "Esqueci minha senha" dizia "se estiver cadastrado, você vai receber", mesmo com o e-mail
--   digitado errado. A dona pediu para conferir antes e só então enviar (2026-12-30).
--
-- O QUE FAZ
--   - email_cadastrado(texto): verdadeiro ou falso, sem login (a pessoa está fora da conta).
--   - Como a resposta revela quem tem conta, há um limite: 10 consultas a cada 15 minutos por
--     endereço de internet. A tabela guarda só o resumo (md5) do endereço, por no máximo 1 dia.
--
-- EXECUTE NO SUPABASE SQL EDITOR (migrations manuais; NÃO usar supabase db push). Idempotente.
-- Sem ela, as telas enviam como antes, com a mensagem antiga.
--
-- ROLLBACK:
--   drop function if exists public.email_cadastrado(text);
--   drop table if exists public.consultas_email;
--   notify pgrst, 'reload schema';
-- ============================================================

create table if not exists public.consultas_email (
  origem text not null,
  em     timestamptz not null default now()
);
create index if not exists consultas_email_origem_em on public.consultas_email (origem, em);
-- Sem policy e sem grant: só a função abaixo lê e grava.
alter table public.consultas_email enable row level security;
revoke all on public.consultas_email from public, anon, authenticated;

create or replace function public.email_cadastrado(p_email text)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_cabecalhos json := nullif(current_setting('request.headers', true), '')::json;
  v_origem     text;
begin
  -- cf-connecting-ip é escrito pela borda do Supabase; x-forwarded-for é a reserva.
  v_origem := md5(coalesce(v_cabecalhos->>'cf-connecting-ip', split_part(v_cabecalhos->>'x-forwarded-for', ',', 1), 'desconhecida'));

  -- Consultas simultâneas do mesmo endereço esperam a vez: sem isso, várias juntas passariam do limite.
  perform pg_advisory_xact_lock(hashtext('email_cadastrado'), hashtext(v_origem));
  delete from public.consultas_email where em < now() - interval '1 day';
  if (select count(*) from public.consultas_email where origem = v_origem and em > now() - interval '15 minutes') >= 10 then
    raise exception 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.' using errcode = 'PT429';
  end if;
  insert into public.consultas_email (origem) values (v_origem);

  return exists (select 1 from auth.users where lower(email) = lower(trim(p_email)));
end;
$$;
revoke all on function public.email_cadastrado(text) from public;
grant execute on function public.email_cadastrado(text) to anon, authenticated;

notify pgrst, 'reload schema';
