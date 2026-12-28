import { Sk } from '@/components/Skeleton';

/**
 * Skeleton do perfil da cliente — um só para o `loading.tsx` (navegação) e o `page.tsx` (carga):
 * volta + cartão com foto, nome e ações + 4 números + abas com a lista e a lateral.
 */
export default function PerfilClienteSkeleton() {
  return (
    <div className="bm-page">
      <Sk className="h-4 w-20 mt-2.5 mb-4" />
      <div className="fic pc-painel">
        <Sk className="w-[72px] h-[72px] md:w-[92px] md:h-[92px] rounded-[26px] flex-shrink-0" />
        <div className="fic-quem flex flex-col gap-2.5"><Sk className="h-7 w-48" /><Sk className="h-4 w-36" /><Sk className="h-6 w-24 rounded-lg" /></div>
        <div className="fic-acoes">
          <Sk className="h-[42px] w-28 rounded-[11px]" />
          <Sk className="h-[42px] w-28 rounded-[11px]" />
          {[1, 2, 3].map(i => <Sk key={i} className="h-[42px] w-[42px] rounded-[11px]" />)}
        </div>
      </div>
      <div className="pc-numeros fic-numeros">
        {[1, 2, 3, 4].map(i => <div key={i}><Sk className="h-3.5 w-20" /><Sk className="h-7 w-24" /></div>)}
      </div>
      <div className="fic-grade">
        <div className="pc-painel p-4 flex flex-col gap-3 fic-principal">
          <div className="flex gap-5 pb-2 border-b border-border">{[72, 122, 84].map((w, i) => <Sk key={i} className="h-5" style={{ width: w }} />)}</div>
          {[1, 2, 3, 4].map(i => <Sk key={i} className="h-14 w-full" />)}
        </div>
        <div className="pc-painel p-4 flex flex-col gap-2 fic-lado">
          <Sk className="h-5 w-32" /><Sk className="h-10 w-full" />
        </div>
      </div>
    </div>
  );
}
