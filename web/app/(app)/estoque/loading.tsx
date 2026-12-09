import { Sk } from '@/components/Skeleton';

/**
 * Skeleton da tela de Estoque — corresponde ao layout do redesign Fichário (2026-12):
 * título + busca, abas Produtos / Movimentações, filtros com o valor em estoque e a tabela
 * (Produto / Tipo / Em estoque / Mínimo / Custo unit. / Movimentar).
 */
export default function EstoqueLoading() {
  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <Sk className="h-8 w-32 mb-2" />
          <Sk className="h-3.5 w-44" />
        </div>
        <Sk className="h-9 w-24 rounded-lg" />
      </div>
      <div className="flex gap-2 mb-5">
        <Sk className="h-10 flex-1 sm:max-w-md rounded-lg" />
        <Sk className="h-10 w-36 rounded-lg ml-auto" />
      </div>

      {/* Abas Produtos / Movimentações */}
      <div className="flex gap-4 border-b border-border mb-4">
        <Sk className="h-8 w-20 rounded-t-md" />
        <Sk className="h-8 w-28 rounded-t-md" />
      </div>

      {/* Filtros + valor em estoque */}
      <div className="flex gap-1.5 mb-4 overflow-x-auto">
        {[70, 170, 150, 140].map((w, i) => (
          <Sk key={i} className="h-8 rounded-full flex-shrink-0" style={{ width: `${w}px` }} />
        ))}
      </div>

      {/* Tabela com scroll horizontal no mobile */}
      <div className="rounded-[10px] border border-border bg-surface overflow-y-hidden overflow-x-auto">
        <div className="min-w-[760px] divide-y divide-[var(--color-border-soft)]">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Sk className="h-4 w-44" />
              <Sk className="h-3.5 w-28" />
              <Sk className="h-4 w-16 ml-auto" />
              <Sk className="h-8 w-44 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
