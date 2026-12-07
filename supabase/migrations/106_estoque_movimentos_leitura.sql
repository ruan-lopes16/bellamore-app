-- 106 — Leitura das movimentações de estoque (histórico vazio).
--
-- Bug: `estoque_movimentos` tem RLS ligado desde a 001, mas nenhuma policy de SELECT foi criada
-- (a 004 só criou INSERT/UPDATE/DELETE; conferido no retrato de produção de 2026-10-02:
-- docs/superpowers/notes/2026-10-02-pg-policies-producao.csv). Sem policy de leitura o Postgres
-- devolve ZERO linhas, sem erro: entradas e saídas eram gravadas (o saldo do produto mudava pelo
-- trigger), mas a aba Movimentações, o "Histórico" do produto e a aba Estoque dos Relatórios
-- apareciam sempre vazios — web e app.
--
-- Correção: mesma regra de leitura de `produtos` ("produtos: membro ve") — quem é da empresa vê as
-- movimentações dela. A escrita continua como estava (INSERT/UPDATE/DELETE da 004/083/089/090).
--
-- Idempotente. Rollback:
--   drop policy if exists "estoque_movimentos: membro ve" on public.estoque_movimentos;

drop policy if exists "estoque_movimentos: membro ve" on public.estoque_movimentos;
create policy "estoque_movimentos: membro ve" on public.estoque_movimentos
  for select
  using (empresa_id in (select minha_empresas()));
