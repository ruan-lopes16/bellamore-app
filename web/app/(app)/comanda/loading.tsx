import { Sk } from '@/components/Skeleton';
import MigalhaSetor from '@/components/MigalhaSetor';
import { PrivacyToggle } from '@/components/privacy';

/**
 * Skeleton da Comanda — mesma "casca" da tela (classes bm-comanda-shell / bm-faixa-comanda): no
 * celular o título fica na faixa roxa; à esquerda Semana/Mês, a semana e a lista do dia; no
 * computador, à direita, o espaço da comanda aberta.
 */
export default function ComandaLoading() {
  return (
    <div className="bm-page flex gap-0 -mx-4 lg:-mx-8 overflow-hidden bm-comanda-shell bm-comanda-com-faixa">
      <div className="flex lg:w-[20rem] xl:w-[21rem] w-full flex-shrink-0 border-r border-border flex-col bg-bg">
        <div className="px-3 pt-3 pb-2 border-b border-border flex-shrink-0">
          <div className="bm-faixa-comanda flex items-start justify-between gap-3 mb-2">
            <div className="min-w-0">
              <MigalhaSetor />
              <h1 className="bm-faixa-titulo text-[22px] lg:text-[24px]" style={{ fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.15 }}>Comandas</h1>
            </div>
            <span className="bm-faixa-acoes"><PrivacyToggle /></span>
          </div>
          <Sk className="h-10 w-full rounded-full mb-2" />
          <div className="flex items-center gap-0.5">
            <Sk className="w-7 h-7 rounded-[10px] flex-shrink-0" />
            <div className="flex gap-0.5 flex-1 justify-between">
              {[1, 2, 3, 4, 5, 6, 7].map(i => <Sk key={i} className="flex-1 h-11 rounded-lg" />)}
            </div>
            <Sk className="w-7 h-7 rounded-[10px] flex-shrink-0" />
          </div>
        </div>
        <div className="p-2 flex flex-col gap-1.5">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="rounded-[10px] p-3 border border-border bg-surface flex items-start gap-3">
              <Sk className="w-9 h-9 rounded-full flex-shrink-0" />
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <Sk className="h-3.5 w-2/3 max-w-[140px]" />
                <Sk className="h-3 w-1/2 max-w-[90px]" />
              </div>
              <Sk className="h-5 w-16 rounded-full flex-shrink-0" />
            </div>
          ))}
        </div>
      </div>
      <div className="hidden lg:flex flex-1 flex-col items-center justify-center gap-3">
        <Sk className="w-12 h-12 rounded-[10px]" />
        <Sk className="h-5 w-48" />
        <Sk className="h-4 w-64" />
      </div>
    </div>
  );
}
