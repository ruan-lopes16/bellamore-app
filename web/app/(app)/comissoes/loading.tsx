import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';
import { CartoesComissoesSkeleton, NumerosComissoesSkeleton } from './ComissoesSkeleton';

/**
 * Skeleton de Comissões, no desenho da visão da gestão: cabeçalho real com os períodos e o mês,
 * a faixa de 3 números (do período, já pago, a pagar) e um cartão por profissional.
 */
export default function ComissoesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Comissões" apoio acoes={1} linha2={
        <>
          <Sk className="h-[42px] w-[430px] max-w-full rounded-xl" />
          <Sk className="h-[42px] w-[206px] rounded-full" />
        </>
      } />
      <NumerosComissoesSkeleton />
      <div className="cms-secao"><Sk className="h-4 w-32" /></div>
      <CartoesComissoesSkeleton />
    </div>
  );
}
