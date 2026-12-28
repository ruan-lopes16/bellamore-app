import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';
import { ListaEquipeSkeleton } from './EquipeSkeleton';

/** Skeleton da Equipe: cabeçalho real com busca e a lista de pessoas. */
export default function EquipeLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Equipe" apoio acoes={1} linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto"><Sk className="h-10 w-44 rounded-lg" /></div>
        </>
      } />
      <ListaEquipeSkeleton/>
    </div>
  );
}
