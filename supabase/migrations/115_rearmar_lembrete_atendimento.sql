-- Migration 115 — Reativa o lembrete quando o atendimento muda de horário.
-- Aplicar no Supabase SQL Editor após a 114. Mantém a marcação em outras edições.
create or replace function public.rearmar_lembrete_atendimento()
returns trigger
language plpgsql
as $$
begin
  if new.data_hora_inicio is distinct from old.data_hora_inicio then
    new.lembrete_30min_em := null;
  end if;
  return new;
end;
$$;

drop trigger if exists rearmar_lembrete_atendimento on public.agendamentos;
create trigger rearmar_lembrete_atendimento
before update of data_hora_inicio on public.agendamentos
for each row execute function public.rearmar_lembrete_atendimento();
