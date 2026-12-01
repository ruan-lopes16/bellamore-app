'use client';

/**
 * Campo "Cliente pagou adiantado?" do agendamento (Agenda e perfil da cliente). Valor livre que
 * nasce com o total do atendimento (tudo pago) e forma de pagamento opcional. A regra de gravação
 * e validação fica em `@shared/taxa-reserva` (buildPagamentoAdiantadoInsert / validarPagamentoAdiantado).
 */
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';
import type { MetodoPagamentoTaxa } from '@shared/taxa-reserva';

export const METODOS_ADIANTADO: { key: MetodoPagamentoTaxa; label: string }[] = [
  { key: 'pix', label: 'PIX' },
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'credito', label: 'Crédito' },
  { key: 'debito', label: 'Débito' },
];

export function PagamentoAdiantadoCampo({ ligado, onLigado, valor, onValor, metodo, onMetodo, total, inputClass }: {
  ligado: boolean;
  onLigado: (v: boolean) => void;
  valor: string;
  /** Chamado quando a pessoa digita (marca o valor como editado à mão). */
  onValor: (v: string) => void;
  metodo: MetodoPagamentoTaxa | null;
  onMetodo: (m: MetodoPagamentoTaxa | null) => void;
  total: number;
  inputClass: string;
}) {
  const pago = parseValorBR(valor);
  return (
    <div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={ligado} onChange={e => onLigado(e.target.checked)}
          className="w-4 h-4 rounded border-border accent-primary"/>
        <span className="text-xs font-semibold text-text-2 uppercase tracking-wide">Cliente pagou adiantado?</span>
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
              : pago >= total - 0.005
              ? 'Tudo pago. Na comanda o atendimento já aparece quitado.'
              : `Na comanda o valor é descontado; faltará ${formatarMoeda(Math.max(0, total - pago))}.`}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2" role="group" aria-label="Forma do pagamento adiantado">
            {METODOS_ADIANTADO.map(m => (
              <button key={m.key} type="button" aria-pressed={metodo === m.key}
                onClick={() => onMetodo(metodo === m.key ? null : m.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  metodo === m.key ? 'bg-primary text-white border-primary' : 'bg-bg text-text-2 border-border hover:border-primary/40'
                }`}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
