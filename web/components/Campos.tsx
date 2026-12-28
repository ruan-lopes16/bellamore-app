'use client';

/** Campos que as gavetas e janelas dividem: opções em pílula, alternador, dinheiro, interruptor, deslizante e contador. */
import type { CSSProperties, InputHTMLAttributes, ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';

/** Botões de escolha única (motivo, categoria, forma). Tocar na escolhida de novo desmarca, quando `soltar`. */
export function Opcoes<T extends string>({ rotulo, opcoes, valor, onChange, soltar = false }: {
  rotulo: string;
  opcoes: { key: T; label: string }[];
  valor: T | '';
  onChange: (v: T | '') => void;
  soltar?: boolean;
}) {
  return (
    <div className="pc-filtros" role="group" aria-label={rotulo}>
      {opcoes.map(o => (
        <button key={o.key} type="button" aria-pressed={valor === o.key}
          onClick={() => onChange(soltar && valor === o.key ? '' : o.key)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Controle de duas ou três posições (Despesa | Retirada, Por data | Parcelas…). */
export function Alternador<T extends string>({ rotulo, opcoes, valor, onChange, disabled = false }: {
  rotulo: string;
  opcoes: { key: T; label: string }[];
  valor: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="ag-visao pc-alternador" role="group" aria-label={rotulo}>
      {opcoes.map(o => (
        <button key={o.key} type="button" aria-pressed={valor === o.key} disabled={disabled} onClick={() => onChange(o.key)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Campo de dinheiro com o "R$" dentro. */
export function CampoReais({ valor, onChange, ...input }: {
  valor: string; onChange: (v: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <span className="pc-reais">
      <span aria-hidden>R$</span>
      <input className="pc-entrada" value={valor} onChange={e => onChange(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off" {...input}/>
    </span>
  );
}

/** Liga e desliga. O nome vem de `rotulo`; use `LinhaChave` quando o texto fica ao lado. */
export function Interruptor({ ligado, onChange, rotulo, descritoPor, disabled, dica }: {
  ligado: boolean;
  onChange: (v: boolean) => void;
  rotulo: string;
  descritoPor?: string;
  disabled?: boolean;
  dica?: string;
}) {
  return (
    <button type="button" role="switch" className="pc-chave" aria-checked={ligado} aria-label={rotulo} aria-describedby={descritoPor}
      disabled={disabled} title={dica} onClick={() => onChange(!ligado)}/>
  );
}

/** Interruptor com nome e explicação à esquerda. */
export function LinhaChave({ titulo, children, ligado, onChange, disabled }: {
  titulo: string;
  children?: ReactNode;
  ligado: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="pc-liga">
      <span><b>{titulo}</b>{children && <small>{children}</small>}</span>
      <Interruptor ligado={ligado} onChange={onChange} rotulo={titulo} disabled={disabled}/>
    </div>
  );
}

/** Controle deslizante: arrastar ou usar as setas do teclado. O número exato fica num campo ao lado. */
export function Deslizante({ valor, onChange, min, max, passo = 1, rotulo, texto, disabled }: {
  valor: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  passo?: number;
  rotulo: string;
  /** Valor em palavras para leitores de tela ("1 hora e 30"). */
  texto?: string;
  disabled?: boolean;
}) {
  const v = Math.min(max, Math.max(min, Number.isFinite(valor) ? valor : min));
  return (
    <span className="block">
      <input type="range" className="pc-deslize" aria-label={rotulo} aria-valuetext={texto} min={min} max={max} step={passo} value={v} disabled={disabled}
        style={{ '--v': `${((v - min) / (max - min)) * 100}%` } as CSSProperties} onChange={e => onChange(Number(e.target.value))}/>
    </span>
  );
}

/** − número +. Com `onTexto`, o número também pode ser digitado. */
export function Contador({ valor, onChange, min = 0, max, rotulo, texto, onTexto, disabled }: {
  valor: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  /** O que está sendo contado, para os botões ("sessões de Drenagem"). */
  rotulo: string;
  texto?: string;
  onTexto?: (t: string) => void;
  disabled?: boolean;
}) {
  return (
    <span className="pc-conta" role="group" aria-label={rotulo}>
      <button type="button" aria-label={`Diminuir ${rotulo}`} disabled={disabled || valor <= min} onClick={() => onChange(valor - 1)}><Minus size={16}/></button>
      {onTexto
        ? <input value={texto ?? String(valor)} onChange={e => onTexto(e.target.value)} onFocus={e => e.target.select()} inputMode="numeric" aria-label={rotulo} autoComplete="off" disabled={disabled}/>
        : <b aria-live="polite">{valor}</b>}
      <button type="button" aria-label={`Aumentar ${rotulo}`} disabled={disabled || (max !== undefined && valor >= max)} onClick={() => onChange(valor + 1)}><Plus size={16}/></button>
    </span>
  );
}

/** Um traço por sessão, as usadas em cor. Decorativo: o número está sempre escrito ao lado. */
export function Sessoes({ total, usadas }: { total: number | null; usadas: number }) {
  return (
    <span className="pc-sessoes" aria-hidden>
      {total === null ? <i className="livre"/> : Array.from({ length: Math.min(total, 24) }, (_, i) => <i key={i} className={i < Math.ceil(usadas * Math.min(1, 24 / total)) ? 'feita' : undefined}/>)}
    </span>
  );
}
