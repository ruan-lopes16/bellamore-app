import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton de Clientes: cabeçalho real + busca, ordem e "Nova cliente" + filtros + lista. */
export default function ClientesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Clientes" acoes={1} linha2={
        <>
          <Sk className="h-[42px] flex-1 min-w-[220px] sm:max-w-md rounded-[11px]" />
          <Sk className="h-[42px] w-36 rounded-[11px]" />
          <div className="ml-auto"><Sk className="h-10 w-36 rounded-lg" /></div>
        </>
      } />
      <div className="flex gap-2 mb-3.5 overflow-hidden">
        {[86, 76, 98, 104, 142, 122].map((w, i) => <Sk key={i} className="h-9 rounded-full flex-shrink-0" style={{ width: w }} />)}
      </div>
      <SkPainelLista linhas={8} colunas={3} />
    </div>
  );
}
