import { SkCabecalho } from '@/components/SkCabecalho';
import { Sk } from '@/components/Skeleton';

/** Índice ao lado e um assunto aberto; no celular, só o índice (a tela abre nele). */
export function ConfiguracoesSkeleton() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Configurações" apoio/>
      <div className="cf no-indice" aria-hidden>
        <div className="cf-menu">
          {[3, 3, 1, 3].map((n, g) => (
            <div key={g}>{Array.from({ length: n }, (_, i) => <span key={i} className="cf-esp"><Sk className="h-4 w-4 rounded-md"/><Sk className="h-4 w-32"/></span>)}</div>
          ))}
        </div>
        <div className="cf-lado">
          <div className="pc-painel cf-painel">
            <Sk className="h-7 w-48 mb-6"/>
            <div className="flex items-center gap-4 mb-6"><Sk className="h-20 w-20 rounded-2xl"/><div><Sk className="h-4 w-24 mb-2"/><Sk className="h-9 w-32 rounded-xl"/></div></div>
            <div className="pc-dupla">
              {Array.from({ length: 6 }, (_, i) => <div key={i}><Sk className="h-3.5 w-20 mb-2"/><Sk className="h-11 rounded-xl"/></div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
