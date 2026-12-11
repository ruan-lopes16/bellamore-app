import { Sk } from '@/components/Skeleton';
import { SkCabecalho, SkPainelLista } from '@/components/SkCabecalho';

/** Skeleton da Equipe: cabeçalho real com abas + lista de profissionais. */
export default function EquipeLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Equipe" apoio acoes={1} abas={['Profissionais', 'Histórico']} linha2={
        <Sk className="h-10 w-44 rounded-lg ml-auto" />
      } />
      <SkPainelLista linhas={5} colunas={4} />
    </div>
  );
}
