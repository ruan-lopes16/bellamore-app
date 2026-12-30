'use client';

/** Aba Taxas: reserva e cancelamento geradas no mês, com "Recebi" (forma opcional) e "Dispensar". */
import Link from 'next/link';
import { CircleHelp, ShieldCheck } from 'lucide-react';
import { MenuSuspenso } from '@/components/MenuSuspenso';
import { Secret } from '@/components/privacy';
import { Retrato } from '@/components/Retrato';
import { Vazio } from '@/components/Vazio';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { chaveDiaBRT } from '@shared/periodos';
import type { TaxaCancelamento, TaxaReserva } from '@/types';
import { FORMAS, diaMes, infoMetodo } from './tipos';

type Tipo = 'reserva' | 'cancelamento';
type Taxa = TaxaReserva | TaxaCancelamento;

const SELO = { pago: ['verde', 'Paga'], retida: ['', 'Retida'], pendente: ['ambar', 'Pendente'], cancelada: ['', 'Cancelada'] } as const;

function detalhe(t: Taxa): string {
  if (t.paga_em) return `Pago ${diaMes(chaveDiaBRT(t.paga_em))}${t.metodo ? `, ${infoMetodo(t.metodo).label}` : ''}`;
  if (t.status === 'pago') return 'Pago';
  if (t.status === 'retida') return 'Retida sem pagamento prévio';
  return `Gerada ${diaMes(chaveDiaBRT(t.created_at))}`;
}

export function TaxasFinanceiro({ reserva, cancelamento, podeMarcarTaxas, temColunaCobrar, ocupada, onReceber, onDispensar }: {
  reserva: TaxaReserva[];
  cancelamento: TaxaCancelamento[];
  podeMarcarTaxas: boolean;
  /** "Dispensar" só existe com a migration 091. */
  temColunaCobrar: boolean;
  /** Taxa com gravação em curso. */
  ocupada: string | null;
  onReceber: (tipo: Tipo, taxa: Taxa, metodo: string | null) => void;
  onDispensar: (taxa: TaxaCancelamento) => void;
}) {
  if (reserva.length === 0 && cancelamento.length === 0) {
    return (
      <section className="pc-painel">
        <Vazio icone={ShieldCheck} titulo="Nenhuma taxa de reserva ou cancelamento neste mês">Elas aparecem aqui quando um horário cobra reserva ou é cancelado com taxa.</Vazio>
      </section>
    );
  }

  const grupo = (tipo: Tipo, titulo: string, lista: Taxa[]) => lista.length > 0 && (
    <section className="pc-painel" aria-label={titulo}>
      <div className="pc-topo">
        <h2>{titulo}</h2>
        <span className="fin-apoio">{lista.length} {lista.length === 1 ? 'lançamento' : 'lançamentos'}</span>
      </div>
      <ul className="pc-lista">
        {lista.map(t => {
          const nome = t.cliente?.nome ?? 'Cliente';
          const [tom, rotulo] = SELO[t.status];
          return (
            <li key={t.id} className="pc-linha fin-quebra">
              <Retrato nome={nome} tam={40}/>
              <span className="pc-meio">
                {t.cliente_id ? <Link href={`/clientes/${t.cliente_id}`} className="fin-cliente" data-item><b>{nome}</b></Link> : <b>{nome}</b>}
                <small>{detalhe(t)}</small>
              </span>
              <span className="pc-valor"><Secret>{fmtBRL(Number(t.valor))}</Secret></span>
              <span className={`pc-selo ${tom}`}>{rotulo}</span>
              {t.status === 'pendente' && podeMarcarTaxas && (
                <span className="fin-acoes">
                  {tipo === 'cancelamento' && t.status === 'pendente' && podeMarcarTaxas && temColunaCobrar && (
                    <button type="button" className="cmd-botao pequeno" disabled={ocupada === t.id} onClick={() => onDispensar(t as TaxaCancelamento)}>Dispensar</button>
                  )}
                  <MenuSuspenso rotulo={`Como ${nome} pagou`} className="cmd-botao cheio pequeno" aria-label={`Recebi a taxa de ${nome}`}
                    itens={[
                      ...FORMAS.map(f => ({ chave: f.key, rotulo: f.label, icone: infoMetodo(f.key).icon, aoEscolher: () => onReceber(tipo, t, f.key) })),
                      { chave: 'sem', rotulo: 'Não sei a forma', detalhe: 'Marca como paga mesmo assim', icone: CircleHelp, aoEscolher: () => onReceber(tipo, t, null) },
                    ]}>{ocupada === t.id ? 'Salvando' : 'Recebi'}</MenuSuspenso>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="fin-pilha">
      {grupo('reserva', 'Taxas de reserva', reserva)}
      {grupo('cancelamento', 'Taxas de cancelamento', cancelamento)}
    </div>
  );
}
