import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';
import { LinhasCarregando } from './pecas';

/** Skeleton do Estoque na aba Hoje: cabeçalho real com abas, os quatro botões e as duas listas. */
export default function EstoqueLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Estoque" apoio acoes={1} abas={['Hoje', 'Produtos', 'Movimentações', 'Dinheiro']} />
      <div className="es-acoes">
        {[1, 2, 3, 4].map(i => <Sk key={i} className="h-[80px] rounded-2xl" />)}
      </div>
      <div className="es-duas">
        {[4, 5].map(n => <div key={n} className="pc-painel"><LinhasCarregando n={n} /></div>)}
      </div>
    </div>
  );
}
