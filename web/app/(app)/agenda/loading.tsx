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
      {/* Faixa da semana */}
      <div className="flex items-center gap-1 mb-4">
        <Sk className="w-8 h-8 rounded-lg flex-shrink-0" />
        <div className="flex flex-1 gap-1">{[1, 2, 3, 4, 5, 6, 7].map(i => <Sk key={i} className="flex-1 h-14 rounded-md" />)}</div>
        <Sk className="w-8 h-8 rounded-lg flex-shrink-0" />
      </div>
      {/* Grade do dia */}
      <div className="rounded-[10px] border border-border bg-surface overflow-hidden">
        {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
          <div key={i} className="flex items-stretch gap-3 px-3 h-16 border-b border-[var(--color-border-soft)] last:border-0">
            <Sk className="h-3 w-10 mt-2 flex-shrink-0" />
            {i % 3 !== 0 && <Sk className="flex-1 my-2 rounded-md" style={{ maxWidth: i % 2 ? '70%' : '55%' }} />}
          </div>
        ))}
      </div>
    </div>
  );
}
