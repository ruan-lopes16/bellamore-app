import { Sk } from '@/components/Skeleton';

/** Esqueletos de Comissões, iguais na navegação (`loading.tsx`) e na troca de período. */
export function NumerosComissoesSkeleton({ n = 3 }: { n?: number }) {
  return (
    <div className="pc-numeros cms-resumo" data-n={n} style={{ '--n': n } as React.CSSProperties}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i}>
          <Sk className="h-3.5 w-24 max-w-full"/>
          <Sk className="mt-2 h-6 w-28 max-w-full"/>
          <Sk className="mt-2 h-3 w-20 max-w-full"/>
        </div>
      ))}
    </div>
  );
}

export function CartoesComissoesSkeleton() {
  return (
    <div className="cms-lista">
      {[52, 40, 60, 46].map((w, i) => (
        <div key={i} className="pc-painel">
          <div className="pc-linha">
            <Sk className="h-12 w-12 flex-shrink-0 rounded-full"/>
            <div className="flex-1"><Sk className="h-4" style={{ width: `${w}%`, maxWidth: 220 }}/><Sk className="mt-2 h-3 w-32"/></div>
            <Sk className="h-5 w-24"/>
          </div>
        </div>
      ))}
    </div>
  );
}

export function HistoricoComissoesSkeleton() {
  return (
    <div className="pc-painel">
      <div className="cms-ferramentas"><Sk className="h-10 w-72 max-w-full rounded-xl"/><Sk className="h-9 w-56 rounded-full"/></div>
      {[1, 2, 3, 4, 5].map(i => (
        <div key={i} className="pc-linha">
          <Sk className="h-3.5 w-11"/>
          <div className="flex-1"><Sk className="h-3.5 w-2/5"/><Sk className="mt-2 h-3 w-1/4"/></div>
          <Sk className="h-4 w-20"/>
        </div>
      ))}
    </div>
  );
}
