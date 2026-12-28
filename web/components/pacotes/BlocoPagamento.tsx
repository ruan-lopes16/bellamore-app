'use client';

/**
 * @file BlocoPagamento.tsx
 * Bloco de pagamento da Venda avulsa (web/app/(app)/vendas/page.tsx), em componente: botões de forma
 * (podem se repetir), valor por pagamento, maquininha, bandeira, parcelas e taxa/líquido da
 * configuração (shared/taxas-cartao.ts). Taxa nunca inventada: sem linha cadastrada, avisa e o
 * pagamento é gravado sem taxa. Usado pela venda de pacote ("Cobrar agora").
 */
import type { CSSProperties } from 'react';
import { Banknote, CreditCard, Gift, X, AlertCircle } from 'lucide-react';
import {
  fmtTaxa, valorLiquido, maquininhaPadrao, opcoesMaquininha, bandeirasAtivas, parcelasDisponiveis, type ConfigCartoes,
} from '@shared/taxas-cartao';
import { taxaDoSplit, parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { IconePix } from '@/components/IconePix';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';

/** Pagamento na tela (valor como texto). */
export type SplitTela = { metodo: string; valor: string; bandeira?: string; parcelas?: number; maquininhaId?: string | null };

export const METODOS_PAG = [
  { id: 'pix',      label: 'PIX',      icon: IconePix,   cor: '#4F46E5', bg: '#EEF2FF' },
  { id: 'dinheiro', label: 'Dinheiro', icon: Banknote,   cor: '#16A34A', bg: '#F0FDF4' },
  { id: 'credito',  label: 'Crédito',  icon: CreditCard, cor: '#D97706', bg: '#FEF3C7' },
  { id: 'debito',   label: 'Débito',   icon: CreditCard, cor: '#9D174D', bg: '#FDF2F8' },
  { id: 'cortesia', label: 'Cortesia', icon: Gift,       cor: '#6B7280', bg: '#F9FAFB' },
];

/** Converte os pagamentos da tela para valores numéricos (entrada de resumoComanda/montarPagamentos). */
export function splitsNumericos(splits: SplitTela[]) {
  return splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
}

export function BlocoPagamento({
  splits, onChange, config, falta, permitirCortesia, desabilitado = false,
}: {
  splits: SplitTela[];
  onChange: (s: SplitTela[]) => void;
  config: ConfigCartoes;
  /** Quanto ainda falta cobrir: o novo pagamento já vem com esse valor. */
  falta: number;
  /** Cortesia (só com comanda.desconto, igual à comanda). */
  permitirCortesia: boolean;
  desabilitado?: boolean;
}) {
  const maquininhaDoSplit = (s: SplitTela) =>
    config.maquininhas.find(m => m.id === s.maquininhaId) ?? maquininhaPadrao(config);
  const alterar = (idx: number, mudar: (s: SplitTela) => SplitTela) => onChange(splits.map((s, i) => (i === idx ? mudar(s) : s)));
  const formas = METODOS_PAG.filter(m => permitirCortesia || m.id !== 'cortesia');

  function adicionar(metodo: string) {
    const cartao = metodo === 'credito' || metodo === 'debito';
    onChange([...splits, {
      metodo,
      valor: falta > 0 ? falta.toFixed(2).replace('.', ',') : '',
      ...(cartao ? { maquininhaId: maquininhaPadrao(config)?.id ?? null } : {}),
    }]);
  }
  /** Troca a maquininha; se ela aceita menos parcelas que as escolhidas, ajusta para o máximo dela. */
  function trocarMaquininha(idx: number, maquininhaId: string) {
    const maq = config.maquininhas.find(m => m.id === maquininhaId);
    alterar(idx, s => ({ ...s, maquininhaId, parcelas: maq && (s.parcelas ?? 1) > maq.maxParcelas ? maq.maxParcelas : s.parcelas }));
  }

  return (
    <fieldset disabled={desabilitado} className="pac-pagamento">
      <div className="cmd-formas" role="group" aria-label="Forma de pagamento" style={{ '--n': formas.length } as CSSProperties}>
        {formas.map(({ id, label, icon: Icon, cor }) => (
          <button key={id} type="button" aria-label={label} aria-pressed={splits.some(s => s.metodo === id)} onClick={() => adicionar(id)}>
            <Icon size={21} strokeWidth={1.9} style={{ color: tintaNoTema(cor) }}/>
            <b>{label}</b>
          </button>
        ))}
      </div>

      {splits.length > 0 && (
        <ul className="cmd-pagos">
          {splits.map((sp, i) => {
            const m = METODOS_PAG.find(x => x.id === sp.metodo) ?? METODOS_PAG[0];
            const isCard = sp.metodo === 'credito' || sp.metodo === 'debito';
            const maquininha = maquininhaDoSplit(sp);
            const opcoes = opcoesMaquininha(config, maquininha?.id);
            const valorN = parseValorBR(sp.valor);
            const taxa = isCard ? taxaDoSplit(sp, config) : null;
            return (
              <li key={i}>
                <div className="cmd-pago">
                  <span className="cmd-pago-icone" style={{ background: fundoNoTema(m.cor, m.bg), color: tintaNoTema(m.cor) }}><m.icon size={17}/></span>
                  <b>{m.label}</b>
                  <label className="cmd-dinheiro"><span aria-hidden>R$</span>
                    <input aria-label={`Valor do pagamento em ${m.label}`} value={sp.valor} inputMode="decimal" placeholder="0,00" autoComplete="off"
                      onChange={e => alterar(i, s => ({ ...s, valor: e.target.value }))}/>
                  </label>
                  <button type="button" className="cmd-icone tirar" aria-label={`Remover ${m.label}`} onClick={() => onChange(splits.filter((_, j) => j !== i))}><X size={16}/></button>
                </div>
                {isCard && (
                  <div className="cmd-cartao">
                    {opcoes.textoUnica && <p>{opcoes.textoUnica}</p>}
                    <div className="cmd-bandeiras" role="group" aria-label={`Bandeira do pagamento em ${m.label}`}>
                      {bandeirasAtivas(config).map(b => (
                        <button key={b.chave} type="button" aria-pressed={sp.bandeira === b.chave} onClick={() => alterar(i, s => ({ ...s, bandeira: b.chave }))}>{b.nome}</button>
                      ))}
                    </div>
                    <div className="cmd-cartao-campos">
                      {opcoes.mostrarSeletor && (
                        <label>Maquininha
                          <select className="pc-entrada" aria-label={`Maquininha do pagamento em ${m.label}`} value={maquininha?.id ?? ''} onChange={e => trocarMaquininha(i, e.target.value)}>
                            {opcoes.opcoes.map(mq => <option key={mq.id} value={mq.id}>{mq.rotulo}</option>)}
                          </select>
                        </label>
                      )}
                      {sp.metodo === 'credito' && (
                        <label>Parcelas
                          <select className="pc-entrada" aria-label="Parcelas no crédito" value={sp.parcelas ?? 1} onChange={e => alterar(i, s => ({ ...s, parcelas: Number(e.target.value) }))}>
                            {(maquininha ? parcelasDisponiveis(maquininha) : [1]).map(n => (
                              <option key={n} value={n}>{n}x{n === 1 ? ' (à vista)' : ` de ${fmtBRL(valorN / n)}`}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                    {taxa === null
                      ? <p className="ambar"><AlertCircle size={13}/>Taxa não cadastrada para esta combinação</p>
                      : valorN > 0 && <p>Taxa {fmtTaxa(taxa)}. O salão recebe <b>{fmtBRL(valorLiquido(valorN, taxa))}</b>.</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
