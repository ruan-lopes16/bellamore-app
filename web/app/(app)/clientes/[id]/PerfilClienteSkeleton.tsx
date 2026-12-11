import { Sk } from '@/components/Skeleton';

/**
 * Skeleton do perfil da cliente — um só para o `loading.tsx` (navegação) e o `page.tsx` (carga):
 * migalha + avatar e nome + ações (no celular numa linha própria) + 4 números + abas com a lista.
 */
export default function PerfilClienteSkeleton() {
  return (
    <div className="bm-page">
      <Sk className="h-3.5 w-40 mb-2" />
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <Sk className="w-11 h-11 rounded-full flex-shrink-0" />
          <div className="flex flex-col gap-2"><Sk className="h-6 w-48" /><Sk className="h-3.5 w-36" /></div>
        </div>
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map(i => <Sk key={i} className="h-10 w-10 rounded-lg" />)}
          <Sk className="h-10 w-28 rounded-lg" />
        </div>
      </div>
      <div className="rounded-[10px] border border-border bg-surface grid grid-cols-2 md:grid-cols-4 mb-5">
        {[1, 2, 3, 4].map(i => <div key={i} className="p-4"><Sk className="h-3 w-20 mb-2" /><Sk className="h-6 w-24" /></div>)}
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
        <div className="rounded-[10px] border border-border bg-surface p-4 flex flex-col gap-3">
          <div className="flex gap-5 pb-2 border-b border-border">{[64, 110, 76].map((w, i) => <Sk key={i} className="h-4" style={{ width: w }} />)}</div>
          {[1, 2, 3, 4].map(i => <Sk key={i} className="h-12 w-full" />)}
        </div>
        <div className="rounded-[10px] border border-border bg-surface p-4 flex flex-col gap-2">
          <Sk className="h-4 w-20" /><Sk className="h-8 w-full" />
        </div>
      </div>
    </div>
  );
}
