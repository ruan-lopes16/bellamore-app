'use client';

import { MessageCircle } from 'lucide-react';
import { Alternador, CampoReais, LinhaChave } from '@/components/Campos';
import { formatMoeda } from '@/lib/masks';
import { parseValorBR } from '@shared/comanda-fechamento';
import type { CamposEmpresa, ModoTaxa, MudarCampos } from './tipos';

const MODOS: { key: ModoTaxa; label: string }[] = [
  { key: 'percentual', label: '% do serviço' },
  { key: 'fixo', label: 'Valor fixo (R$)' },
];
/** Serviço usado no exemplo do rodapé. */
const EXEMPLO = 150;

function ModoEValor({ modo, valor, rotulos, desligado, onModo, onValor }: {
  modo: ModoTaxa; valor: string; rotulos: Record<ModoTaxa, string>; desligado: boolean;
  onModo: (m: ModoTaxa) => void; onValor: (v: string) => void;
}) {
  return (
    <div className="pc-dupla">
      <div className="pc-campo"><span>Modo de cobrança</span>
        <Alternador rotulo="Modo de cobrança" opcoes={MODOS} valor={modo} disabled={desligado} onChange={onModo}/>
      </div>
      <label className="pc-campo"><span>{rotulos[modo]}</span>
        {modo === 'fixo'
          ? <CampoReais valor={valor} onChange={onValor} disabled={desligado}/>
          : (
            <span className="cf-pct">
              <input className="pc-entrada" value={valor} onChange={e => onValor(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off" disabled={desligado}/>
              <span aria-hidden>%</span>
            </span>
          )}
      </label>
    </div>
  );
}

const cobrado = (modo: ModoTaxa, valor: string) => {
  const v = parseValorBR(valor);
  return `R$ ${formatMoeda(modo === 'percentual' ? Math.round(EXEMPLO * v) / 100 : v)}`;
};

export function SecaoReserva({ campos, mudar, podeEditar }: { campos: CamposEmpresa; mudar: MudarCampos; podeEditar: boolean }) {
  const { taxaAplicaCancelado, taxaAplicaFaltou } = campos;
  const cobraCancelamento = campos.taxaAtiva && (taxaAplicaCancelado || taxaAplicaFaltou);
  const quando = taxaAplicaCancelado && taxaAplicaFaltou ? 'quem cancelar ou faltar' : taxaAplicaCancelado ? 'quem cancelar' : 'quem faltar';

  return (
    <>
      <LinhaChave titulo="Taxa de reserva" ligado={campos.reservaAtiva} disabled={!podeEditar} onChange={v => mudar({ reservaAtiva: v })}>
        Ao agendar, sugere um valor de reserva, que você pode mudar, para cobrar da cliente na marcação.
      </LinhaChave>
      {campos.reservaAtiva && (
        <div className="cf-dentro">
          <ModoEValor modo={campos.reservaModo} valor={campos.reservaValor} desligado={!podeEditar}
            rotulos={{ percentual: 'Percentual sugerido', fixo: 'Valor sugerido' }}
            onModo={m => mudar({ reservaModo: m })} onValor={v => mudar({ reservaValor: v })}/>
        </div>
      )}

      <LinhaChave titulo="Taxa de cancelamento" ligado={campos.taxaAtiva} disabled={!podeEditar} onChange={v => mudar({ taxaAtiva: v })}>
        Quando a cliente cancela ou falta, o app pergunta se você quer cobrar. A cobrança fica pendente no Financeiro.
      </LinhaChave>
      {campos.taxaAtiva && (
        <div className="cf-dentro">
          <ModoEValor modo={campos.taxaModo} valor={campos.taxaValor} desligado={!podeEditar}
            rotulos={{ percentual: 'Percentual da taxa', fixo: 'Valor da taxa' }}
            onModo={m => mudar({ taxaModo: m })} onValor={v => mudar({ taxaValor: v })}/>
          <div className="cf-marcas">
            <label className="pc-marcar">
              <input type="checkbox" checked={taxaAplicaCancelado} disabled={!podeEditar} onChange={e => mudar({ taxaAplicaCancelado: e.target.checked })}/>
              <span>Aplicar quando o agendamento for cancelado</span>
            </label>
            <label className="pc-marcar">
              <input type="checkbox" checked={taxaAplicaFaltou} disabled={!podeEditar} onChange={e => mudar({ taxaAplicaFaltou: e.target.checked })}/>
              <span>Aplicar quando a cliente faltar</span>
            </label>
          </div>
        </div>
      )}

      <p className="pc-nota marca">
        <MessageCircle size={18} aria-hidden/>
        <span>
          Exemplo, em um serviço de R$ {formatMoeda(EXEMPLO)}: {campos.reservaAtiva ? <>a reserva sugerida é <b>{cobrado(campos.reservaModo, campos.reservaValor)}</b></> : 'não há reserva'}
          {cobraCancelamento ? <>, e {quando} deve <b>{cobrado(campos.taxaModo, campos.taxaValor)}</b>, se você confirmar.</> : ', e cancelar ou faltar não custa nada.'}
        </span>
      </p>
    </>
  );
}
