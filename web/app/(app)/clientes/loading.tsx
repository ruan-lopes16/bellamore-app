import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton de Clientes: cabeçalho real + busca e "Nova cliente" + chips de segmento + lista. */
export default function ClientesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Clientes" acoes={1} linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto"><Sk className="h-10 w-32 rounded-lg" /></div>
        </>
      } />
      <div className="flex gap-1.5 mb-4 overflow-hidden">
        {[64, 70, 96, 72, 56, 86, 74].map((w, i) => <Sk key={i} className="h-8 rounded-full flex-shrink-0" style={{ width: w }} />)}
      </div>
      <SkPainelLista linhas={8} colunas={3} />
    </div>
  );
}
