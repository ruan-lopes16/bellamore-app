-- ============================================================
-- MIGRATION 111 — Profissional edita o próprio pedido de bloqueio
--
-- POR QUÊ: a policy de UPDATE de agenda_bloqueios ("bloqueios: aprovar", 083) só aceita quem tem
-- `agenda.aprovar_bloqueios`. Com a edição de bloqueio nas telas, a profissional precisa poder
-- corrigir o PRÓPRIO pedido enquanto ele está pendente.
--
-- O QUE FAZ: soma uma policy de UPDATE (policies permissivas se somam; a 083 fica intacta).
--   USING      — só linha pendente, criada por ela, da agenda dela.
--   WITH CHECK — a linha continua pendente, dela e sem revisão: não dá para aprovar o próprio
--                pedido, passar para outra profissional nem virar bloqueio geral.
-- Depois de aprovado, só quem aprova bloqueios altera.
--
-- EXECUTE NO SUPABASE SQL EDITOR (migrations manuais; NÃO usar supabase db push). Idempotente.
-- Sem ela, a dona/gestora já edita; a profissional recebe aviso de falta de permissão.
--
-- ROLLBACK: drop policy if exists "bloqueios: editar o proprio pedido" on public.agenda_bloqueios;
-- ============================================================

drop policy if exists "bloqueios: editar o proprio pedido" on public.agenda_bloqueios;
create policy "bloqueios: editar o proprio pedido" on public.agenda_bloqueios for update
  using (
    empresa_id in (select minha_empresas())
    and situacao = 'pendente'
    and escopo = 'profissional'
    and profissional_id = auth.uid()
    and criado_por = auth.uid()
  )
  with check (
    empresa_id in (select minha_empresas())
    and situacao = 'pendente'
    and escopo = 'profissional'
    and profissional_id = auth.uid()
    and criado_por = auth.uid()
    and motivo is not null
    and revisado_por is null
    and revisado_em is null
  );

notify pgrst, 'reload schema';
