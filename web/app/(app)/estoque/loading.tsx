import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton do Estoque: cabeçalho real com abas + busca + chips + lista de produtos. */
export default function EstoqueLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Estoque" apoio acoes={1} abas={['Produtos', 'Movimentações']} linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto"><Sk className="h-10 w-36 rounded-lg" /></div>
        </>
      } />
      <div className="flex gap-1.5 mb-4 overflow-hidden">
        {[60, 160, 140, 130].map((w, i) => <Sk key={i} className="h-8 rounded-full flex-shrink-0" style={{ width: w }} />)}
      </div>
      <SkPainelLista linhas={8} colunas={3} />
    </div>
  );
}
