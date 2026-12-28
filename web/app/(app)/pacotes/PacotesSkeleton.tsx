import { Sk } from '@/components/Skeleton';

/** Cartões do catálogo carregando: usados na navegação (`loading.tsx`) e na primeira carga da tela. */
export function PacotesSkeleton() {
  return (
    <div className="pac-grade" role="status" aria-label="Carregando os pacotes">
      {[1, 2, 3].map(i => <Sk key={i} className="h-[190px] rounded-[16px]"/>)}
    </div>
  );
}
