import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/** Skeleton da Agenda: cabeçalho real (faixa no celular) + faixa da semana + grade do dia. */
export default function AgendaLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Agenda" acoes={1} linha2={
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full">
          <Sk className="h-10 w-full sm:w-56 rounded-lg" />
          <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
            <Sk className="h-10 w-28 rounded-lg" />
            <span className="flex-1 sm:hidden" />
            <Sk className="h-10 w-28 rounded-lg" />
          </div>
        </div>
      } />
      {/* Faixa da semana: mesma caixa da real (borda, respiro e setas), para não pular ao carregar */}
      <div className="mb-4 flex items-center gap-0.5 sm:gap-1 rounded-[10px] border border-border bg-surface p-1 sm:p-1.5 max-w-full">
        <div className="w-7 sm:w-9 h-14 flex items-center justify-center flex-shrink-0"><Sk className="w-4 h-4 rounded" /></div>
        <div className="flex flex-1 gap-0.5 sm:gap-1 min-w-0">{[1, 2, 3, 4, 5, 6, 7].map(i => <Sk key={i} className="flex-1 min-w-0 h-14 rounded-md" />)}</div>
        <div className="w-7 sm:w-9 h-14 flex items-center justify-center flex-shrink-0"><Sk className="w-4 h-4 rounded" /></div>
      </div>
      {/* Clientes agendadas (uma linha de texto) */}
      <div className="mb-3 px-1 h-5 flex items-center"><Sk className="h-3.5 w-64 max-w-full" /></div>
      <SkGradeAgenda />
    </div>
  );
}

/**
 * Só a grade do dia em blocos. A timeline usa isto ao recarregar o dia: o cabeçalho e a faixa
 * da semana reais já estão na tela, e repetir a tela inteira (cabeçalho com a faixa roxa de
 * margem negativa + outra semana) fazia a semana subir para cima da faixa roxa no celular.
 */
export function SkGradeAgenda() {
  return (
    <div className="rounded-[10px] border border-border bg-surface overflow-hidden">
      {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
        <div key={i} className="flex items-stretch gap-3 px-3 h-16 border-b border-[var(--color-border-soft)] last:border-0">
          <Sk className="h-3 w-10 mt-2 flex-shrink-0" />
          {i % 3 !== 0 && <Sk className="flex-1 my-2 rounded-md" style={{ maxWidth: i % 2 ? '70%' : '55%' }} />}
        </div>
      ))}
    </div>
  );
}
