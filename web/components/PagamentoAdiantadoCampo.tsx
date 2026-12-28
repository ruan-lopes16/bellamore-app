'use client';

/**
 * Campo "Cliente pagou adiantado?" do agendamento (Agenda e perfil da cliente). Valor livre que
 * nasce com o total do atendimento (tudo pago) e forma de pagamento opcional. A regra de gravação
 * e validação fica em `@shared/taxa-reserva` (validarPagamentoAdiantado); o valor vira crédito no saldo da
 * cliente (`buildCreditoSaldoInsert` em `@shared/saldo-cliente`), com validade opcional.
 */
import { useEffect, useState } from 'react';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';
import type { MetodoPagamentoTaxa } from '@shared/taxa-reserva';

export const METODOS_ADIANTADO: { key: MetodoPagamentoTaxa; label: string }[] = [
  { key: 'pix', label: 'PIX' },
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'credito', label: 'Crédito' },
  { key: 'debito', label: 'Débito' },
];

export function PagamentoAdiantadoCampo({ ligado, onLigado, valor, onValor, metodo, onMetodo, total, inputClass,
  validadeDias, onValidadeDias, diasPadrao, saldoDisponivel }: {
  ligado: boolean;
  onLigado: (v: boolean) => void;
  valor: string;
  /** Chamado quando a pessoa digita (marca o valor como editado à mão). */
  onValor: (v: string) => void;
  metodo: MetodoPagamentoTaxa | null;
  onMetodo: (m: MetodoPagamentoTaxa | null) => void;
  total: number;
  inputClass: string;
  /** Dias de validade do crédito; null = não expira; 0 = campo vazio/inválido (a tela barra ao salvar). */
  validadeDias: number | null;
  onValidadeDias: (d: number | null) => void;
  /** Validade padrão da empresa (null = não expira): volta ao desmarcar "Não expira". */
  diasPadrao: number | null;
  /** Saldo que a cliente já tem (antes deste pagamento). */
  saldoDisponivel: number;
}) {
  const pago = parseValorBR(valor);
  // O que a pessoa digita fica como texto (pode ficar vazio); só números inteiros >= 1 sobem para a tela.
  const [texto, setTexto] = useState(validadeDias ? String(validadeDias) : '');
  useEffect(() => {
    if (validadeDias && validadeDias !== parseInt(texto, 10)) setTexto(String(validadeDias));
  }, [validadeDias]); // eslint-disable-line react-hooks/exhaustive-deps
  const saldoFinal = saldoDisponivel + (pago > 0 ? pago : 0);
  return (
    <div>
      {saldoDisponivel > 0 && (
        <p className="text-[12px] font-semibold text-text-2 mb-1.5">Saldo disponível: {formatarMoeda(saldoDisponivel)}</p>
      )}
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={ligado} onChange={e => onLigado(e.target.checked)}
          className="w-4 h-4 rounded border-border accent-primary"/>
        <span className="text-[13px] font-medium text-text-2">Cliente pagou adiantado?</span>
      </label>
      {ligado && (
        <div className="mt-2">
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
            <input value={valor} onChange={e => onValor(e.target.value)}
              inputMode="decimal" placeholder="0,00" aria-label="Valor pago adiantado"
              className={`${inputClass} pl-9`}/>
          </div>
          <p className="text-[11px] text-text-3 mt-1">
            {total <= 0
              ? 'Escolha o serviço: o valor é preenchido com o total do atendimento.'
              : `Vira saldo da cliente: ${formatarMoeda(saldoFinal)} no total. A comanda usa o saldo automaticamente.`}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2" role="group" aria-label="Forma do pagamento adiantado">
            {METODOS_ADIANTADO.map(m => (
              <button key={m.key} type="button" aria-pressed={metodo === m.key}
                onClick={() => onMetodo(metodo === m.key ? null : m.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  metodo === m.key ? 'bg-primary text-on-solid border-primary' : 'bg-bg text-text-2 border-border hover:border-primary/40'
                }`}>
                {m.label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 mt-2 text-[12px] text-text-2">
            <input type="checkbox" checked={validadeDias == null}
              onChange={e => onValidadeDias(e.target.checked ? null : (diasPadrao ?? 90))}
              className="w-4 h-4 rounded border-border accent-primary"/>
            Não expira
          </label>
          {validadeDias != null && (
            <div className="flex items-center gap-2 mt-1">
              <input inputMode="numeric" value={texto} aria-label="Validade do saldo em dias"
                onChange={e => {
                  const t = e.target.value.replace(/\D/g, '');
                  setTexto(t);
                  const n = parseInt(t, 10);
                  onValidadeDias(n >= 1 ? n : 0);
                }}
                className={`${inputClass} w-28`}/>
              <span className="text-[12px] text-text-3">dias de validade</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
