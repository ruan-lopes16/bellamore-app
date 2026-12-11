import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton de Serviços e pacotes (aba Serviços): cabeçalho real com abas + busca + lista. */
export default function ServicosLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Serviços e pacotes" apoio acoes={1} abas={['Serviços', 'Pacotes', 'Pacotes vendidos', 'Relatório']} linha2={
        <>
          <Sk className="h-10 flex-1 min-w-[220px] sm:max-w-md rounded-lg" />
          <div className="ml-auto"><Sk className="h-10 w-32 rounded-lg" /></div>
        </>
      } />
      <SkPainelLista linhas={8} colunas={3} cabecalho={false} />
    </div>
  );
}
