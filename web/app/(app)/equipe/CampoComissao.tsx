'use client';

/**
 * Comissão por atendimento: a régua para chegar perto e o campo para o valor exato (aceita "45,5").
 * O texto vai cru para a API, que valida de 0 a 100; em branco significa "não informado".
 */
import { Deslizante } from '@/components/Campos';
import { formatarMoeda } from '@shared/moeda';
import { normalizarComissao } from '@shared/equipe';

export function CampoComissao({ valor, onChange, apoio, disabled }: {
  valor: string;
  onChange: (v: string) => void;
  /** Frase depois do exemplo (ex.: a partir de quando vale). */
  apoio?: string;
  disabled?: boolean;
}) {
  const n = normalizarComissao(valor.trim());
  return (
    <div className="pc-campo" role="group" aria-label="Comissão por atendimento">
      <span className="eq-comissao-topo">
        <span>Comissão por atendimento</span>
        <span className="eq-pct">
          <input className="pc-entrada" value={valor} onChange={e => onChange(e.target.value)} aria-label="Comissão em porcentagem"
            inputMode="decimal" placeholder="0" autoComplete="off" disabled={disabled} onFocus={e => e.target.select()}/>
          <span aria-hidden>%</span>
        </span>
      </span>
      <Deslizante valor={n ?? 0} onChange={v => onChange(String(v))} min={0} max={100} rotulo="Ajustar a comissão" texto={`${n ?? 0}%`} disabled={disabled}/>
      <small>
        {n === null ? 'Use um número de 0 a 100.' : `Em um serviço de R$ 100,00, fica com ${formatarMoeda(n ?? 0)}.`}{apoio ? ` ${apoio}` : ''}
      </small>
    </div>
  );
}
