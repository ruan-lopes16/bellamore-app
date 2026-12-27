-- ============================================================
-- MIGRATION 114 — Ícone dos produtos à venda (PDV)
--
-- POR QUÊ: em Vendas o desenho do produto saía só do nome; nome desconhecido ficava com a caixa.
--
-- O QUE FAZ: produtos.icone e produtos.icone_cor guardam a escolha feita no cadastro. Nulo = automático
--   pelo nome. A lista de desenhos e cores fica em shared/icone-produto.ts; aqui só o formato da chave.
--   As policies de `produtos` não mudam: grava quem tem `estoque.acessar`.
--
-- EXECUTE NO SUPABASE SQL EDITOR (migrations manuais; NÃO usar supabase db push). Idempotente.
-- Aplicar depois da 113. Sem ela, tudo segue no automático e a escolha é recusada com aviso.
--
-- ROLLBACK:
--   alter table public.produtos drop column if exists icone, drop column if exists icone_cor;
--   notify pgrst, 'reload schema';
-- ============================================================

alter table public.produtos
  add column if not exists icone     text,
  add column if not exists icone_cor text;

alter table public.produtos drop constraint if exists produtos_icone_check;
alter table public.produtos add constraint produtos_icone_check
  check (icone ~ '^[a-z_]{1,30}$' and icone_cor ~ '^[a-z_]{1,30}$');

notify pgrst, 'reload schema';
