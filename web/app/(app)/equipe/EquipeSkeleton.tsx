import { Sk } from '@/components/Skeleton';

/** Lista da Equipe carregando: usada na navegação (`loading.tsx`) e na primeira carga da tela. */
export function ListaEquipeSkeleton() {
  return (
    <div className="pc-painel" aria-hidden>
      {[1, 2, 3, 4].map(i => (
        <div key={i} className="pc-linha">
          <Sk className="h-12 w-12 rounded-full flex-shrink-0"/>
          <div className="flex-1 min-w-0"><Sk className="h-4 w-40 max-w-full mb-2"/><Sk className="h-3 w-56 max-w-full"/></div>
          <Sk className="hidden md:block h-3 w-44"/>
          <Sk className="h-4 w-20"/>
        </div>
      ))}
    </div>
  );
}
