'use client';

/** Uma despesa na lista: abre para editar no toque e tem "Pagar" ao lado. Usada no Resumo, no Calendário e em Despesas. */
import { Fragment, type ReactNode } from 'react';
import { Banknote, Check, Pencil } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { calcularParcelaDerivada, diasParaVencimento, progressoVencimento, type DespesaRecorrenteTemplate } from '@shared/despesas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';
import { diaMes, textoPrazo, type Despesa } from './tipos';

export type AcoesDespesa = {
  podeEditar: boolean;
  pagandoId: string | null;
  onAbrir: (d: Despesa) => void;
  onPagar: (d: Despesa) => void;
  /** Histórico das mensais: dá o número da parcela das recorrentes com data para acabar. */
  historico: DespesaRecorrenteTemplate[];
};

/** '3/10', do cadastro ou deduzida pelo histórico; vazio quando não é parcelada. */
function textoParcela(d: Despesa, historico: DespesaRecorrenteTemplate[]): string {
  if (d.total_parcelas) return `${d.parcela_atual ?? 1}/${d.total_parcelas}`;
  if (!d.recorrente || d.periodicidade !== 'mensal' || !d.recorrencia_ate || !d.data_vencimento) return '';
  const derivada = calcularParcelaDerivada(d.descricao, d.categoria, d.data_vencimento, d.recorrencia_ate, historico);
  return derivada ? `${derivada.atual}/${derivada.total}` : '';
}

export function LinhaDespesa({ despesa: d, acoes }: { despesa: Despesa; acoes: AcoesDespesa }) {
  const hoje = hojeBRT();
  const pendente = d.status === 'pendente';
  const dias = pendente && d.data_vencimento ? diasParaVencimento(d.data_vencimento, hoje) : null;
  const progresso = pendente && d.data_vencimento ? progressoVencimento(d.created_at ?? hoje, d.data_vencimento, hoje) : null;
  const tom = !pendente ? 'verde' : dias !== null && dias < 0 ? 'rosa' : dias !== null && dias <= 3 ? 'ambar' : 'neutro';
  const parcela = textoParcela(d, acoes.historico);
  const partes: ReactNode[] = [
    d.categoria,
    d.recorrente && (parcela ? `recorrente ${parcela}` : 'recorrente'),
    !d.recorrente && parcela && `parcela ${parcela}`,
    pendente
      ? d.data_vencimento ? `vence ${diaMes(d.data_vencimento)}` : 'sem vencimento'
      : `paga ${d.data_pagamento ? `em ${diaMes(d.data_pagamento)}` : ''}`.trim(),
    dias !== null && <span className={dias < 0 ? 'rosa' : dias <= 3 ? 'ambar' : ''}>{textoPrazo(dias)}</span>,
  ].filter(Boolean);
  const miolo = <>
    <span className={`pc-icone ${tom}`}>{pendente ? <Banknote size={18}/> : <Check size={18}/>}</span>
    <span className="pc-meio">
      <b>{d.descricao}</b>
      <small className="fin-frase">{partes.map((p, i) => <Fragment key={i}>{i > 0 && ', '}{p}</Fragment>)}</small>
    </span>
    <span className="pc-valor"><Secret>{fmtBRL(Number(d.valor))}</Secret></span>
  </>;

  return (
    <li className="fin-despesa">
      {acoes.podeEditar
        ? <button type="button" className="pc-linha" data-item onClick={() => acoes.onAbrir(d)} title="Editar despesa">{miolo}<Pencil size={15} className="fin-lapis" aria-hidden/></button>
        : <div className="pc-linha">{miolo}</div>}
      {acoes.podeEditar && pendente && (
        <button type="button" className="cmd-botao pequeno" onClick={() => acoes.onPagar(d)} disabled={!!acoes.pagandoId} aria-label={`Pagar ${d.descricao}`}>
          {acoes.pagandoId === d.id ? 'Pagando' : 'Pagar'}
        </button>
      )}
      {progresso !== null && <span aria-hidden className={`fin-prazo ${tom}`}><i style={{ width: `${progresso * 100}%` }}/></span>}
    </li>
  );
}
