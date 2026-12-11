import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/** Skeleton de Configurações: cabeçalho real + índice (e, no computador, o painel ao lado). */
export default function ConfiguracoesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Configurações" apoio />
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5 lg:items-start">
        <div className="rounded-[10px] border border-border bg-surface p-2 flex flex-col gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <Sk key={i} className="h-9 rounded-[7px]" />)}
        </div>
        <div className="hidden lg:flex flex-col gap-4 max-w-2xl">
          <Sk className="h-28 rounded-[10px]" />
          <Sk className="h-80 rounded-[10px]" />
        </div>
      </div>
    </div>
  );
}
