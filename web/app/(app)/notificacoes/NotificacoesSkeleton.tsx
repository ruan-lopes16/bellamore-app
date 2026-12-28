import { SkCabecalho } from '@/components/SkCabecalho';
import { Sk } from '@/components/Skeleton';

/** Linhas de aviso enquanto a lista carrega. */
export function SkAvisos({ linhas = 3 }: { linhas?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="pc-linha"><Sk className="h-10 w-10 rounded-xl"/><div className="flex-1"><Sk className="h-4 w-1/2 mb-2"/><Sk className="h-3.5 w-2/3"/></div></div>
      ))}
    </div>
  );
}

export function NotificacoesSkeleton() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Notificações" apoio/>
      <div className="nt" aria-hidden>
        {[3, 4].map(n => (
          <div key={n} className="pc-painel"><div className="pc-topo"><Sk className="h-5 w-24"/></div><SkAvisos linhas={n}/></div>
        ))}
      </div>
    </div>
  );
}
