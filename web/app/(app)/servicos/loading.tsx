import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';
import { ServicosSkeleton } from './ServicosSkeleton';

/** Skeleton de Serviços e pacotes (aba Serviços): cabeçalho real com abas + busca + lista. */
export default function ServicosLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Serviços e pacotes" apoio acoes={1} abas={['Serviços', 'Pacotes', 'Pacotes vendidos', 'Relatório']} linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto flex gap-2"><Sk className="h-10 w-32 rounded-lg" /><Sk className="h-10 w-36 rounded-lg" /></div>
        </>
      } />
      <ServicosSkeleton/>
    </div>
  );
}
