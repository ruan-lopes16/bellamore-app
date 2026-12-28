'use client';

import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  chaveDoMesExibido, chaveDiaExibido, gradeCalendarioMes, rotuloIntervaloMes, rotuloMesAno, rotuloDiaExtenso,
  DIAS_SEMANA_ABREV,
} from '@shared/periodos';

export type FinanceMonthCalendarProps = {
  month: Date;
  isOpen: boolean;
  isNextDisabled: boolean;
  onToggle: () => void;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  /** Ações à direita do seletor (ex.: Exportar, "+ Criar" por último). */
  acoes?: React.ReactNode;
};

/**
 * Seletor de mês do Financeiro com calendário (só visual: a tela filtra o mês
 * inteiro). Grade, rótulos e semana no domingo vêm de @shared/periodos — o app
 * usa as mesmas funções (mobile/components/CalendarioMesFinanceiro.tsx).
 */
export function FinanceMonthCalendar({
  month,
  isOpen,
  isNextDisabled,
  onToggle,
  onPreviousMonth,
  onNextMonth,
  acoes,
}: FinanceMonthCalendarProps) {
  const chave = chaveDoMesExibido(month);
  const labelTitle = rotuloMesAno(chave);
  const rangeLabel = rotuloIntervaloMes(chave);
  const gridDays = gradeCalendarioMes(chave, chaveDiaExibido(month));

  // Mesmo visual do seletor de mês único (pílula branca, setas de 34px — padrão do dono, 2026-12);
  // tocar no mês abre o calendário. `acoes` ficam à direita da mesma linha (ex.: Exportar).
  const seta = 'w-[34px] h-[34px] rounded-full flex items-center justify-center text-text-2 hover:bg-bg focus:outline-none focus:ring-2 focus:ring-primary/20 transition active:scale-90 disabled:opacity-30 disabled:pointer-events-none';
  return (
    <div className="flex flex-col mb-5">
      <div className="flex items-center justify-between gap-2">
      <div className="inline-flex items-center bg-surface border border-border rounded-full p-[3px] flex-shrink-0">
        <button
          type="button"
          onClick={onPreviousMonth}
          aria-label="Mês anterior"
          className={seta}
        >
          <ChevronLeft size={18} strokeWidth={2.4} />
        </button>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls="finance-month-calendar-grid"
          aria-label={`${isOpen ? 'Fechar' : 'Abrir'} calendário de ${labelTitle} (${rangeLabel})`}
          className="h-[34px] w-[150px] px-2 rounded-full text-center hover:bg-bg focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
        >
          <span className="flex items-center justify-center gap-1 text-[13.5px] font-bold capitalize text-text whitespace-nowrap tabular-nums">
            {labelTitle}
            <ChevronDown
              size={13}
              aria-hidden="true"
              className={`text-text-4 transition ${isOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={onNextMonth}
          disabled={isNextDisabled}
          aria-label="Próximo mês"
          className={seta}
        >
          <ChevronRight size={18} strokeWidth={2.4} />
        </button>
      </div>
      {acoes && <div className="flex items-center gap-2">{acoes}</div>}
      </div>

      {isOpen && (
        <div className="mt-3 bg-surface border border-border rounded-2xl p-4 sm:p-5 w-full max-w-md shadow-sm self-center">
          <div
            id="finance-month-calendar-grid"
            role="grid"
            aria-label={`Calendario de ${labelTitle}`}
            className="grid grid-cols-7 gap-1"
          >
            {DIAS_SEMANA_ABREV.map(day => (
              <div
                key={day}
                role="columnheader"
                className="h-8 flex items-center justify-center text-[11px] font-semibold text-text-4"
              >
                {day}
              </div>
            ))}

            {gridDays.map(c => (
              <div
                key={c.dia}
                role="gridcell"
                aria-label={rotuloDiaExtenso(c.dia)}
                aria-current={c.destacado ? 'date' : undefined}
                data-outside-month={c.foraDoMes ? 'true' : undefined}
                className={`relative min-h-11 min-w-11 flex items-center justify-center rounded-xl text-sm font-bold transition
                  ${c.destacado
                    ? 'bg-primary text-on-solid shadow-sm'
                    : !c.foraDoMes
                      ? 'text-text-2'
                      : 'text-text-4 opacity-60'}`}
              >
                {c.numero}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
