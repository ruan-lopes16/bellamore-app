import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/** Skeleton da Agenda: cabeçalho real (faixa no celular), barra, dias da semana e grade do dia. */
export default function AgendaLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Agenda" rotulo="Atendimento" apoio acoes={1} className="bm-cab-linha" linha2={
        <div className="ag-acoes">
          <Sk className="h-11 w-28 rounded-lg" />
          <Sk className="h-11 w-28 rounded-lg" />
        </div>
      } />
      <div className="ag-barra">
        <Sk className="h-[42px] w-full sm:w-52 rounded-[11px]" />
        <Sk className="h-[42px] flex-1 sm:flex-none sm:w-56 rounded-[11px]" />
        <Sk className="h-[42px] w-28 rounded-[11px]" />
        <Sk className="h-[42px] basis-56 grow rounded-[11px]" />
      </div>
      <div className="faixa-semana">
        {[1, 2, 3, 4, 5, 6, 7].map(i => <Sk key={i} className="h-[68px] sm:h-[53px] rounded-xl" />)}
      </div>
      {/* Clientes agendadas (uma linha de texto) */}
      <div className="mb-2.5 px-1 h-5 flex items-center"><Sk className="h-3.5 w-64 max-w-full" /></div>
      <SkGradeAgenda />
    </div>
  );
}

/**
 * Só a grade do dia em blocos. A timeline usa isto ao trocar de período: o cabeçalho, a barra e
 * os dias da semana reais já estão na tela e não se repetem.
 */
export function SkGradeAgenda() {
  return (
    <div className="agenda-quadro">
      {[1, 2, 3, 4, 5, 6].map(i => (
        <div key={i} className="flex items-stretch gap-3 px-3 h-[84px] border-b border-[var(--color-border-soft)] last:border-0">
          <Sk className="h-3 w-9 mt-2 flex-shrink-0" />
          {[0, 1, 2].map(p => (
            <div key={p} className={`flex-1 min-w-0 py-2 ${p === 2 ? 'hidden md:block' : ''}`}>
              {(i + p) % 3 !== 0 && <Sk className="h-full rounded-[11px]" />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
