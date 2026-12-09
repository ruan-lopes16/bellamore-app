import { Sk } from '@/components/Skeleton';

/**
 * Skeleton da tela de Pacotes — layout do redesign Fichário (2026-12):
 * título + busca, linha de vendas do mês, abas Catálogo / Vendidos / Relatório e a tabela.
 */
export default function PacotesLoading() {
  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <Sk className="h-8 w-32 mb-2" />
          <Sk className="h-3.5 w-48" />
        </div>
        <Sk className="h-9 w-9 rounded-lg" />
      </div>
      <div className="flex gap-2 mb-4">
        <Sk className="h-10 flex-1 sm:max-w-md rounded-lg" />
        <Sk className="h-10 w-36 rounded-lg ml-auto" />
      </div>
      <div className="flex items-center gap-4 mb-4">
        <Sk className="h-9 w-44 rounded-full" />
        <Sk className="h-4 w-56" />
      </div>
      <div className="flex gap-4 border-b border-border mb-4">
        <Sk className="h-8 w-20 rounded-t-md" />
        <Sk className="h-8 w-24 rounded-t-md" />
        <Sk className="h-8 w-20 rounded-t-md" />
      </div>
      <div className="rounded-[10px] border border-border bg-surface divide-y divide-[var(--color-border-soft)]">
        {[1, 2, 3, 4, 5].map(i => (
          <div key={i} className="flex items-center gap-4 px-4 py-3.5">
            <Sk className="h-4 w-44" />
            <Sk className="h-3.5 w-56 hidden md:block" />
            <Sk className="h-4 w-20 ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}
