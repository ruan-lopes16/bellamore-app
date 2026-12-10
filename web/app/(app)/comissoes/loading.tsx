import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkFaixaNumeros, SkPainelLista } from '@/components/SkCabecalho';

/**
 * Skeleton de Comissões — o layout da visão da gestão: cabeçalho real com os períodos e o mês,
 * a faixa de 3 números (do período, já pago, a pagar) e a lista por profissional.
 */
export default function ComissoesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Comissões" acoes={1} linha2={
        <>
          <Sk className="h-10 w-[330px] max-w-full rounded-lg" />
          <Sk className="h-10 w-[200px] rounded-full" />
        </>
      } />
      <SkFaixaNumeros n={3} />
      <SkPainelLista linhas={5} colunas={3} />
    </div>
  );
}
