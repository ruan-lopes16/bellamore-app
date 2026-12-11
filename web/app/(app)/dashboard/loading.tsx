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
      {/* Cabeçalho — mesma faixa da tela (roxa no celular): logo, "Agendar" e olho em cima; dia,
          saudação e o mês abaixo. No computador o "Agendar" fica ao lado do mês. */}
      <div className="bm-faixa mb-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 lg:hidden">
          <Sk className="w-9 h-9 rounded-lg" />
          <div className="flex items-center gap-2"><Sk className="h-10 w-28 rounded-lg" /><Sk className="h-9 w-9 rounded-lg" /></div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Sk className="h-3 w-36 mb-2" />
            <Sk className="h-7 w-52" />
          </div>
          <div className="flex items-center gap-2">
            <Sk className="h-10 w-[200px] rounded-full" />
            <Sk className="hidden lg:block h-10 w-28 rounded-lg" />
          </div>
        </div>
      </div>

      {/* Receita (com Meta do mês e gráfico) + Hoje */}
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
          <Sk className="h-[150px] w-full mt-4 rounded-md" />
        </div>
        <div className={PAINEL}>
          <div className="h-12 px-5 flex items-center" style={{ borderBottom: '1px solid var(--color-border-soft)' }}>
            <Sk className="h-3.5 w-14" />
          </div>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="flex items-center justify-between px-5 py-3.5">
              <div><Sk className="h-3.5 w-28 mb-1.5" /><Sk className="h-3 w-20" /></div>
              <Sk className="h-5 w-12" />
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

      {/* Agenda de hoje + Pendências */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[2, 1].map((span, k) => (
          <div key={k} className={`${PAINEL} ${span === 2 ? 'lg:col-span-2' : ''}`}>
            <div className="h-12 px-5 flex items-center" style={{ borderBottom: '1px solid var(--color-border-soft)' }}>
              <Sk className="h-3.5 w-28" />
            </div>
            {[1, 2, 3].map(i => (
              <div key={i} className="flex items-center gap-4 px-5 py-3.5">
                <Sk className="h-4 w-10" />
                <div className="flex-1"><Sk className="h-3.5 w-36 mb-1.5" /><Sk className="h-3 w-24" /></div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
