import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/** Skeleton do Assistente, no desenho da conversa vazia: as perguntas prontas e o campo embaixo. */
export default function AssistenteLoading() {
  return (
    <div className="bm-page as-tela">
      <SkCabecalho titulo="Assistente" apoio />
      <div className="as-coluna">
        <div className="as-fio">
          <Sk className="h-5 w-44" />
          {Array.from({ length: 5 }, (_, i) => <Sk key={i} className="h-10 w-full rounded-lg" />)}
        </div>
        <div className="as-pe"><Sk className="h-[54px] w-full rounded-2xl" /></div>
      </div>
    </div>
  );
}
