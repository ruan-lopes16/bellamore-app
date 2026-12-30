import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';
import { CarregandoProdutos } from './Vitrine';

/** Skeleton de Vendas (Vender): cabeçalho real + produtos à esquerda e o carrinho à direita. */
export default function VendasLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Vendas" apoio linha2={
        <><Sk className="h-[42px] w-44 rounded-[11px]" /><Sk className="h-[42px] flex-1 min-w-[220px] sm:max-w-md rounded-[11px]" /></>
      } />
      <div className="vd">
        <CarregandoProdutos />
        <div className="hidden lg:flex flex-col gap-3 pc-painel p-5">
          <Sk className="h-5 w-24" /><Sk className="h-40 w-full rounded-xl" /><Sk className="h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
