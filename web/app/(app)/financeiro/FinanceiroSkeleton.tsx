import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/**
 * Skeletons do Financeiro — uma definição só, compartilhada pelo `loading.tsx`
 * (skeleton de navegação do App Router) e pelo `page.tsx` (gate `loading` do
 * fetch, que re-dispara a cada troca de mês). Espelham a aba Resumo: a faixa de
 * números, a cascata à esquerda e os vencimentos à direita.
 */

/** Os quatro números do mês. */
export function KpisFinanceiroSkeleton() {
  return (
    <div className="pc-numeros" style={{ '--n': 4 } as React.CSSProperties}>
      {[1, 2, 3, 4].map(i => (
        <div key={i}>
          <Sk className="h-3.5 w-20" />
          <Sk className="mt-2 h-6 w-28 max-w-full" />
          <Sk className="mt-2 h-3 w-24 max-w-full" />
        </div>
      ))}
    </div>
  );
}

/** "De onde veio e para onde foi" e os próximos vencimentos. */
export function GraficosDespesasSkeleton() {
  return (
    <div className="fin-duas">
      <div className="pc-painel">
        <div className="pc-topo"><Sk className="h-4 w-52" /></div>
        <div className="pc-corpo flex flex-col gap-5 pt-2">
          {[100, 14, 86, 30, 26, 32].map((w, i) => (
            <div key={i} className="flex items-center gap-4">
              <Sk className="h-3.5 w-24 flex-shrink-0" />
              <div className="flex-1"><Sk className="h-5" style={{ width: `${w}%` }} /></div>
              <Sk className="h-3.5 w-20 flex-shrink-0" />
            </div>
          ))}
        </div>
      </div>
      <div className="pc-painel">
        <div className="pc-topo"><Sk className="h-4 w-40" /></div>
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="pc-linha">
            <Sk className="h-10 w-10 flex-shrink-0 rounded-xl" />
            <div className="flex-1"><Sk className="h-3.5 w-2/3" /><Sk className="mt-2 h-3 w-1/2" /></div>
            <Sk className="h-3.5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Skeleton da página inteira — usado pelo `loading.tsx` durante a navegação.
 * Cabeçalho, mês e abas reais + as mesmas peças que o `page.tsx` usa no gate de fetch.
 */
export default function FinanceiroSkeleton() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Financeiro" apoio acoes={1} abas={['Resumo', 'Calendário', 'Despesas', 'Taxas', 'Geral']}
        linha2={<><Sk className="h-10 w-[206px] rounded-full" /><span className="flex-1" /><Sk className="h-10 w-28 rounded-lg" /></>} />
      <KpisFinanceiroSkeleton />
      <GraficosDespesasSkeleton />
    </div>
  );
}
