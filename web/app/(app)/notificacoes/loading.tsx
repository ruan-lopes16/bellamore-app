import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/** Skeleton de Notificações: cabeçalho real + Alertas e Avisos em cartões. */
export default function NotificacoesLoading() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Notificações" />
      <Sk className="h-3 w-20 mb-3" />
      <div className="flex flex-col gap-2 mb-8">{[1, 2, 3].map(i => <Sk key={i} className="h-[72px] rounded-[10px]" />)}</div>
      <Sk className="h-3 w-20 mb-3" />
      <div className="flex flex-col gap-2">{[1, 2, 3].map(i => <Sk key={i} className="h-[64px] rounded-[10px]" />)}</div>
    </div>
  );
}
