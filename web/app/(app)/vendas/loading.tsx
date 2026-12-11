import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/** Skeleton de Vendas (Vender): cabeçalho real + produtos à esquerda e o carrinho à direita. */
export default function VendasLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Vendas" apoio acoes={1} />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div>
          <Sk className="h-10 w-full sm:max-w-md rounded-lg mb-3" />
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <Sk key={i} className="h-[104px] rounded-[10px]" />)}
          </div>
        </div>
        <div className="hidden lg:flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-4">
          <Sk className="h-4 w-24" />
          <Sk className="h-10 w-full rounded-lg" />
          <Sk className="h-24 w-full rounded-lg" />
          <Sk className="h-10 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
