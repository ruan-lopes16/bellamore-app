import { Sk } from '@/components/Skeleton';

/**
 * Skeleton da tela de Configurações — layout do redesign Fichário (2026-12):
 * título, índice lateral agrupado (no celular, a lista) e o painel do assunto aberto.
 */
export default function ConfiguracoesLoading() {
  return (
    <div className="bm-page">
      <div className="mb-5">
        <Sk className="h-3 w-16 mb-2" />
        <Sk className="h-8 w-48 mb-2" />
        <Sk className="h-3.5 w-72" />
      </div>
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5 lg:items-start">
        <div className="rounded-[10px] border border-border bg-surface p-2 flex flex-col gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <Sk key={i} className="h-8 rounded-[7px]" />)}
        </div>
        <div className="hidden lg:flex flex-col gap-4 max-w-2xl">
          <Sk className="h-28 rounded-[10px]" />
          <Sk className="h-80 rounded-[10px]" />
        </div>
      </div>
    </div>
  );
}
