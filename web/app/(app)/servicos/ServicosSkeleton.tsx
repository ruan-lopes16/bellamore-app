import { Sk } from '@/components/Skeleton';

/** Lista de serviços carregando: usada na navegação (`loading.tsx`) e na primeira carga da tela. */
export function ServicosSkeleton() {
  return (
    <div className="pc-painel" role="status" aria-label="Carregando os serviços">
      {[1, 2, 3, 4, 5, 6].map(i => (
        <div key={i} className="cat-linha">
          <span className="cat-nome"><Sk className="h-4 w-44"/><Sk className="h-3 w-28"/></span>
          <Sk className="h-3.5 w-12"/><Sk className="h-3 w-28"/><Sk className="h-4 w-16"/>
        </div>
      ))}
    </div>
  );
}
