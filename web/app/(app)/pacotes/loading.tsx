import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';
import { PacotesSkeleton } from './PacotesSkeleton';

/** Skeleton de Serviços e pacotes (abas de pacotes): cabeçalho real com abas + busca, vendas do mês e cartões. */
export default function PacotesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Serviços e pacotes" apoio acoes={1} abas={['Serviços', 'Pacotes', 'Pacotes vendidos', 'Relatório']} abaAtiva="Pacotes" linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto"><Sk className="h-10 w-32 rounded-lg" /></div>
        </>
      } />
      <div className="pac-mes"><Sk className="h-10 w-48 rounded-lg"/><Sk className="h-4 w-56"/></div>
      <PacotesSkeleton/>
    </div>
  );
}
