import { Sk } from '@/components/Skeleton';

/**
 * Skeleton do Início — espelha o layout real de `page.tsx`:
 * cabeçalho na faixa (dia + saudação; mês, olho e Agendar) + a próxima cliente e a linha do dia +
 * painel da Receita com a meta e o gráfico + "Para resolver" + faixa de números do mês.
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

      {/* O dia: próxima cliente + uma linha por profissional */}
      <div className="dia">
        <div className="dia-proxima">
          <div className="dia-cliente">
            <Sk className="size-16 rounded-full" />
            <div>
              <Sk className="h-3.5 w-36 mb-2" />
              <Sk className="h-6 w-44 mb-2" />
              <Sk className="h-3.5 w-28" />
            </div>
          </div>
          <Sk className="h-[46px] w-full sm:w-40 rounded-xl" />
        </div>
        <div className="px-4 sm:px-6 pt-4 pb-5">
          <Sk className="h-4 w-full max-w-72 mb-5" />
          {['ml-[4%] w-1/4', 'ml-[22%] w-1/5', 'ml-[48%] w-1/4'].map(posicao => (
            <div key={posicao} className="h-[65px] flex items-center gap-3 border-t border-[var(--color-border-soft)]">
              <Sk className="size-[30px] rounded-full" />
              <div className="flex-1"><Sk className={`h-8 rounded-full ${posicao}`} /></div>
            </div>
          ))}
        </div>
      </div>

      {/* Receita (com Meta do mês e gráfico) + Para resolver */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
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
          <Sk className="h-[164px] sm:h-[188px] w-full mt-4 rounded-md" />
          <Sk className="h-3 w-full mt-2" />
          <Sk className="h-3 w-36 mt-3" />
        </div>
        <div className={PAINEL}>
          <div className="px-5 pt-4 pb-2"><Sk className="h-4 w-28" /></div>
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="flex items-center gap-3 px-5 py-3">
              <Sk className="size-9 rounded-[11px]" />
              <div className="flex-1"><Sk className="h-3.5 w-full max-w-36 mb-1.5" /><Sk className="h-3 w-full max-w-24" /></div>
              <Sk className="h-9 w-16 rounded-[9px]" />
            </div>
          ))}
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
    </div>
  );
}
