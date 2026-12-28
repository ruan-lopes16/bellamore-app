'use client';

/** Uma profissional na lista: fechado, quanto falta pagar; aberto, a conta do período e as ações. */
import { Check, ChevronDown, HandCoins, History } from 'lucide-react';
import { Retrato } from '@/components/Retrato';
import { SegurarBotao } from '@/components/SegurarBotao';
import { Secret } from '@/components/privacy';
import { proporcaoPaga, rotuloPercentualComissao, type ComissoesDaProfissional } from '@shared/comissoes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

export function CartaoComissao({ prof, foto, anterior, aberta, ordem, podePagar, ocupada, onAbrir, onPagar, onConferir, onHistorico }: {
  prof: ComissoesDaProfissional;
  foto?: string | null;
  /** Pendente de antes do período mostrado. */
  anterior: number;
  aberta: boolean;
  /** Posição na lista, para as linhas entrarem uma depois da outra. */
  ordem: number;
  podePagar: boolean;
  ocupada: boolean;
  onAbrir: () => void;
  /** Segurou até o fim: paga o período. */
  onPagar: () => void;
  /** Abre a confirmação (do período ou do que ficou para trás). */
  onConferir: (anteriores: boolean) => void;
  onHistorico: () => void;
}) {
  const id = prof.profissionalId;
  const temPeriodo = prof.itens.length > 0;
  const devendo = prof.pendente !== 0;

  return (
    <section className="pc-painel cms-cartao" data-aberta={aberta || undefined} style={{ animationDelay: `${Math.min(ordem, 8) * 35}ms` }}>
      <button id={`prof-${id}`} type="button" data-item className="pc-linha" aria-expanded={aberta} aria-controls={`resumo-${id}`} onClick={onAbrir}>
        <Retrato nome={prof.nome} src={foto} tam={48} equipe/>
        <span className="pc-meio">
          <b>{prof.nome}</b>
          <small>
            {!temPeriodo ? 'Sem comissão neste período' : prof.percentual === null ? 'Percentuais diferentes no período' : `${rotuloPercentualComissao(prof.percentual)} por serviço`}
            {anterior !== 0 && <>. Ficou <Secret>{fmtBRL(anterior)}</Secret> de períodos anteriores</>}
          </small>
        </span>
        {temPeriodo && (
          <span className="cms-total">
            <b><Secret>{fmtBRL(devendo ? prof.pendente : prof.total)}</Secret></b>
            <small className={devendo ? 'falta' : 'pago'}>{devendo ? 'a pagar' : 'tudo pago'}</small>
          </span>
        )}
        <ChevronDown size={20} className="cms-seta" aria-hidden/>
      </button>

      <div id={`resumo-${id}`} className="bm-dobra" data-aberta={aberta || undefined} inert={!aberta}>
        <div>
          <dl className="pc-numeros cms-numeros" style={{ '--n': 3 } as React.CSSProperties}>
            <div><dt>Bruto dos serviços</dt><dd><b><Secret>{fmtBRL(prof.bruto)}</Secret></b></dd></div>
            <div><dt>{temPeriodo ? `Comissão (${rotuloPercentualComissao(prof.percentual)})` : 'Comissão'}</dt><dd><b><Secret>{fmtBRL(prof.total)}</Secret></b></dd></div>
            <div><dt>Serviços feitos</dt><dd><b>{prof.servicos}</b></dd></div>
          </dl>
          {temPeriodo && (
            <div className="cms-pago">
              <span className="cms-barra" aria-hidden><i style={{ width: `${proporcaoPaga(prof) * 100}%` }}/></span>
              <span>Já pago <Secret>{fmtBRL(prof.pago)}</Secret></span>
              <span>{devendo ? <>A pagar <Secret>{fmtBRL(prof.pendente)}</Secret></> : 'Nada a pagar'}</span>
            </div>
          )}
          {anterior !== 0 && (
            <div className="cms-antes">
              <span>De períodos anteriores: <b><Secret>{fmtBRL(anterior)}</Secret></b></span>
              {anterior > 0 && podePagar && (
                <button type="button" className="cmd-botao pequeno" disabled={ocupada} onClick={() => onConferir(true)}>Pagar também</button>
              )}
            </div>
          )}
          {temPeriodo && (
            <div className="cms-pe">
              <button type="button" className="cmd-botao" onClick={onHistorico}><History size={17}/> Ver histórico</button>
              {prof.pendente > 0 && podePagar ? (
                <SegurarBotao disabled={ocupada} onConfirmar={onPagar} onToque={() => onConferir(false)}>
                  <HandCoins size={18}/> {ocupada ? 'Registrando…' : <span>Segure para pagar <Secret>{fmtBRL(prof.pendente)}</Secret></span>}
                </SegurarBotao>
              ) : !devendo && <span className="pc-selo verde bm-sucesso"><Check size={16} strokeWidth={2.4}/> Tudo pago no período</span>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
