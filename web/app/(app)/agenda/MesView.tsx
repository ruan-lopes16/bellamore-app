'use client';

import { format, isSameDay, isSameMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Ban } from 'lucide-react';
import { DIAS_SEMANA_ABREV, chaveDiaExibido, hojeBRT, horaBRT } from '@shared/periodos';
import { primeiroNome, type Ag } from './atendimento';
import { gradeDoMes } from './visoes';
import { useDatasAgenda } from './teclado';

/** O que o calendário mostra de cada atendimento. */
export type AgDoMes = Pick<Ag, 'id' | 'data_hora_inicio' | 'status' | 'servico' | 'agendamento_servicos'>
  & { cliente: { nome: string; telefone?: string | null } | null; profissional?: { nome: string } | null };

const NA_CELULA = 3;

/**
 * MesView — calendário mensal da Agenda (domingo primeiro, via `gradeDoMes`). Cada dia mostra os
 * primeiros horários com a cor da categoria, a contagem e a marca de bloqueio. Mesmo filtro por
 * profissional da Timeline (quem chama passa os atendimentos e os dias já filtrados).
 */
export function MesView({
  mes, agsPorDia, diasBloqueados, diaSel, corDe, onDiaClick, onAbrirDia,
}: {
  mes: Date;
  /** Atendimentos por dia 'yyyy-MM-dd', em ordem de horário. */
  agsPorDia: Map<string, AgDoMes[]>;
  /** Dias 'yyyy-MM-dd' com algum bloqueio visível. */
  diasBloqueados: Set<string>;
  diaSel: Date;
  corDe: (a: AgDoMes) => string;
  onDiaClick: (d: Date) => void;
  /** Clique duplo ou Enter no dia já escolhido: abre a grade de horários. */
  onAbrirDia: (d: Date) => void;
}) {
  const hoje = hojeBRT();
  // A sexta semana só aparece quando tem dias do próprio mês.
  const dias = gradeDoMes(mes).filter((d, i, todos) => i < 35 || todos.slice(35).some(x => isSameMonth(x, mes)));
  const botaoData = useDatasAgenda(diaSel, onDiaClick);

  return (
    <div className="mes-grade">
      <div className="mes-semana" aria-hidden>{DIAS_SEMANA_ABREV.map(d => <span key={d}>{d}</span>)}</div>
      <div role="group" aria-label="Calendário. Use as setas para mudar de data." className="mes-dias">
        {dias.map(d => {
          const chave = chaveDiaExibido(d);
          const itens = agsPorDia.get(chave) ?? [];
          const bloqueado = diasBloqueados.has(chave);
          const escolhido = isSameDay(d, diaSel);
          return (
            <button key={chave} type="button" {...botaoData(d)}
              onClick={e => (escolhido && e.detail === 0 ? onAbrirDia(d) : onDiaClick(d))} onDoubleClick={() => onAbrirDia(d)}
              aria-pressed={escolhido} aria-current={chave === hoje ? 'date' : undefined}
              aria-label={[
                format(d, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR }),
                itens.length > 0 && `${itens.length} ${itens.length === 1 ? 'agendamento' : 'agendamentos'}`,
                bloqueado && 'horário bloqueado',
              ].filter(Boolean).join(', ')}
              className={isSameMonth(d, mes) ? undefined : 'fora'}>
              <span className="mes-topo">
                <b>{d.getDate()}</b>
                {bloqueado && <Ban size={13} strokeWidth={2.4} className="mes-bloqueio" />}
                {itens.length > 0 && <small>{itens.length}</small>}
              </span>
              {itens.length > 0 && (
                <span className="mes-itens">
                  {itens.slice(0, NA_CELULA).map(a => (
                    <span key={a.id} className={a.status === 'faltou' ? 'falta' : undefined}>
                      <i style={{ background: corDe(a) }} /><span>{horaBRT(a.data_hora_inicio)} {primeiroNome(a.cliente?.nome)}</span>
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
