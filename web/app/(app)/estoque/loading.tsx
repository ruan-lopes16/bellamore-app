import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton do Estoque na aba Hoje: cabeçalho real com abas, os quatro botões e a lista de compras. */
export default function EstoqueLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Estoque" apoio acoes={1} abas={['Hoje', 'Produtos', 'Dinheiro', 'Movimentações']} />
      <Sk className="h-5 w-40 mb-3" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6">
        {[1, 2, 3, 4].map(i => <Sk key={i} className="h-[68px] rounded-[10px]" />)}
      </div>
      <SkPainelLista linhas={5} colunas={2} />
    </div>
  );
}
