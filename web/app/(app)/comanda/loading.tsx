import { SkCabecalho } from '@/components/SkCabecalho';
import { Sk } from '@/components/Skeleton';

/**
 * Skeleton da Comanda, com a mesma casca da tela: título e ações no topo, a lista do dia à esquerda
 * e, a partir do tablet, o espaço da comanda aberta.
 */
export default function ComandaLoading() {
  return (
    <div className="bm-page bm-comanda-shell">
      <SkCabecalho titulo="Comandas" className="bm-cab-linha" apoio linha2={<div className="ag-acoes"><Sk className="h-[42px] w-36 rounded-[11px]" /></div>} />
      <div className="cmd-grade">
        <section className="cmd-lista">
          <div className="cmd-lista-topo">
            <Sk className="h-[42px] w-full rounded-[11px]" />
            <Sk className="h-[42px] w-full rounded-[11px]" />
            <Sk className="h-11 w-full rounded-2xl" />
            <div className="flex gap-3 py-3"><Sk className="h-4 flex-1" /><Sk className="h-4 flex-1" /></div>
          </div>
          <div className="cmd-carregando">{[1, 2, 3, 4, 5].map(i => (
            <span key={i}><Sk className="w-[38px] h-[38px] rounded-full" /><span><Sk className="h-3.5 w-28" /><Sk className="h-3 w-36" /></span></span>
          ))}</div>
        </section>
        <div className="cmd-mesa cmd-nada">
          <Sk className="w-10 h-10 rounded-xl" />
          <Sk className="h-5 w-48 mt-2" />
          <Sk className="h-4 w-64 max-w-full" />
        </div>
      </div>
    </div>
  );
}
