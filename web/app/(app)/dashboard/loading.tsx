import { Sk } from '@/components/Skeleton';

/**
 * Skeleton do Início — espelha o layout real de `page.tsx`:
 * cabeçalho na faixa (dia + saudação; mês, olho e Agendar) + painel da Receita com a meta e o gráfico +
 * painel Hoje + faixa de números do mês + Agenda de hoje / Pendências.
 *
 * "Contatar esta semana" fica de fora de propósito — some com frequência e desenhá-lo causaria
 * o pulo inverso.
 */
const PAINEL = 'rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)]';

export default function DashboardLoading() {
  return (
    <div className="max-w-6xl mx-auto w-full">
      {/* Mesmo agrupamento de saudação, seletor de mês e ações do cabeçalho real. */}
      <div className="bm-faixa mb-5 grid grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_auto] items-center gap-3">
        <div>
          <Sk className="h-3 w-full max-w-36 mb-2" />
          <Sk className="h-7 w-full max-w-52" />
        </div>
        <Sk className="h-10 w-[200px] rounded-full max-lg:order-last max-lg:col-span-2" />
        <div className="flex items-center gap-2 lg:flex-row-reverse">
          <Sk className="h-11 w-24 rounded-lg" />
          <Sk className="h-10 w-10 rounded-lg" />
        </div>
      </div>

      {/* Receita (com Meta do mês e gráfico) + Hoje */}
      <div className="grid grid-cols-1 sm:grid-cols-[1.7fr_minmax(240px,1fr)] lg:grid-cols-3 gap-4 mb-4">
        <div className={`${PAINEL} lg:col-span-2 p-4 lg:p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <Sk className="h-3 w-28 mb-2" />
              <Sk className="h-8 w-44 mb-2" />
              <Sk className="h-3 w-40" />
            </div>
            <div className="w-full sm:w-64" aria-label="Meta do mês">
              <Sk className="h-3 w-24 mb-2" />
              <Sk className="h-1.5 w-full rounded-full mb-2" />
              <Sk className="h-3 w-32" />
            </div>
          </div>
          <Sk className="h-[108px] sm:h-36 w-full mt-4 rounded-md" />
          <Sk className="h-3 w-full mt-2" />
          <Sk className="h-3 w-36 mt-3" />
        </div>
        <div className={`${PAINEL} flex flex-col px-4`}>
          <div className="h-[53px] flex items-center justify-between">
            <Sk className="h-4 w-28" />
            <Sk className="h-3 w-12" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-1 gap-x-3 flex-1 max-sm:order-last">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="flex max-sm:flex-col sm:items-center sm:justify-between gap-2 py-3">
                <Sk className="h-3.5 w-full max-w-28" /><Sk className="h-5 w-14" />
              </div>
            ))}
          </div>
          <Sk className="h-20 w-full rounded-lg mb-3" />
        </div>
      </div>

      {/* Números do mês — uma faixa (2x2 no celular, colunas no computador) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-[10px] border border-[var(--color-border)] overflow-hidden mb-4"
        style={{ background: 'var(--color-border-soft)' }}>
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="p-4" style={{ background: 'var(--color-surface)' }}>
            <Sk className="h-3 w-20 mb-2" />
            <Sk className="h-5 w-24" />
          </div>
        ))}
      </div>

      {/* Agenda de hoje + Pendências */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[2, 1].map((span, k) => (
          <div key={k} className={`${PAINEL} ${span === 2 ? 'lg:col-span-2' : ''}`}>
            <div className="h-12 px-5 flex items-center" style={{ borderBottom: '1px solid var(--color-border-soft)' }}>
              <Sk className="h-3.5 w-28" />
            </div>
            {[1, 2, 3].map(i => (
              <div key={i} className="flex items-center gap-4 px-5 py-3.5">
                {span === 2 && <><Sk className="h-4 w-10" /><Sk className="max-sm:hidden size-9 rounded-full" /></>}
                <div className="flex-1"><Sk className="h-3.5 w-full max-w-36 mb-1.5" /><Sk className="h-3 w-full max-w-24" /></div>
                {span === 2 && <Sk className="h-6 w-16 rounded-md" />}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
