import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton de Serviços e pacotes (abas de pacotes): cabeçalho real com abas + busca + lista. */
export default function PacotesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Serviços e pacotes" apoio acoes={1} abas={['Pacotes', 'Serviços', 'Pacotes vendidos', 'Relatório']} linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto"><Sk className="h-10 w-32 rounded-lg" /></div>
        </>
      } />
      <SkPainelLista linhas={6} colunas={3} cabecalho={false} />
    </div>
  );
}
