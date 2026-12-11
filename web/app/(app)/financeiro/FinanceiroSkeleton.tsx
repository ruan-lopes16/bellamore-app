import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/**
 * Skeletons do Financeiro — uma definição só, compartilhada pelo `loading.tsx`
 * (skeleton de navegação do App Router) e pelo `page.tsx` (gate `loading` do
 * fetch, que re-dispara a cada troca de mês). Espelham a aba Resumo:
 * demonstrativo à esquerda, gráfico e vencimentos à direita.
 */

/** Demonstrativo do mês ("De onde veio e para onde foi"). */
export function KpisFinanceiroSkeleton() {
  return (
    <div className="bg-surface border border-border rounded-[10px] p-5">
      <Sk className="h-4 w-44 mb-5" />
      <div className="flex flex-col gap-4">
        {[1, 2, 3, 4, 5, 6].map(i => (
          <div key={i} className="flex items-center justify-between gap-4">
            <Sk className="h-3.5 w-1/2 max-w-[160px]" />
            <Sk className="h-3.5 w-20" />
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-border">
          <Sk className="h-4 w-24" />
          <Sk className="h-6 w-28" />
        </div>
      </div>
    </div>
  );
}

/** Gráfico dos últimos meses + próximos vencimentos. */
export function GraficosDespesasSkeleton() {
  return (
    <div className="flex flex-col gap-4 min-w-0">
      <div className="bg-surface border border-border rounded-[10px] p-5">
        <Sk className="h-4 w-32 mb-5" />
        <div className="flex items-end gap-3 h-28">
          {[60, 80, 45, 90, 70, 100].map((h, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
              <Sk className="w-8 rounded-t-sm" style={{ height: `${h}%` }} />
              <Sk className="h-2.5 w-6" />
            </div>
          ))}
        </div>
      </div>
      <div className="bg-surface border border-border rounded-[10px] p-5 flex flex-col gap-3">
        <Sk className="h-4 w-40 mb-1" />
        {[1, 2, 3].map(i => (
          <div key={i} className="flex items-center gap-3">
            <Sk className="h-3.5 flex-1 max-w-[200px]" />
            <Sk className="h-3.5 w-16" />
            <Sk className="h-8 w-14 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Skeleton da página inteira — usado pelo `loading.tsx` durante a navegação.
 * Cabeçalho + mês + abas + as mesmas peças que o `page.tsx` usa no gate de fetch.
 */
export default function FinanceiroSkeleton() {
  return (
    <div className="bm-page">
      {/* Cabeçalho real: no celular a faixa roxa com as abas Mês | Geral; no computador o seletor abaixo */}
      <SkCabecalho titulo="Financeiro" className="!mb-3" abas={['Mês', 'Geral']} />
      <Sk className="hidden lg:block h-10 w-[120px] rounded-lg mb-3" />
      <div className="flex items-center justify-between gap-2 mb-5">
        <Sk className="h-10 w-[226px] rounded-full" />
        <Sk className="h-9 w-9 rounded-lg" />
      </div>
      <div className="flex gap-6 mb-4 border-b border-border pb-2.5">
        {[64, 72, 80, 48].map((w, i) => <Sk key={i} className="h-4" style={{ width: w }} />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-4 items-start">
        <KpisFinanceiroSkeleton />
        <GraficosDespesasSkeleton />
      </div>
    </div>
  );
}
