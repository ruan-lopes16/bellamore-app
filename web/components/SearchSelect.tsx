'use client';

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Check, Search } from 'lucide-react';
import { filtrarPorBusca } from '@shared/busca';

/** Formato de cada opção do dropdown */
export type SelectOpt = {
  value: string;
  label: string;
  /** Texto secundário exibido à direita (ex: telefone, categoria, unidade) */
  sub?: string;
};

interface Props {
  options: SelectOpt[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  'aria-label'?: string;
  disabled?: boolean;
  /** Exige uma escolha confirmada, mesmo que a busca contenha texto. */
  required?: boolean;
  className?: string;
  /** Notifica o pai quando o dropdown abre/fecha (ex: para expandir um modal ao redor) */
  onOpenChange?: (aberto: boolean) => void;
  /**
   * 'filtro' = seletor no topo de uma tela (ex.: profissional da Agenda/Comanda): fundo branco, igual
   * às pílulas de filtro. Padrão 'campo' = campo de formulário (fundo neutro, como os outros inputs).
   */
  variante?: 'campo' | 'filtro';
}

/** Seletor com busca por nome ou informação secundária e um único ponto de foco. */
export function SearchSelect({
  options,
  value,
  onChange,
  placeholder = 'Selecionar...',
  'aria-label': nome = placeholder,
  disabled = false,
  required,
  className = '',
  onOpenChange,
  variante = 'campo',
}: Props) {
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState(false);
  const [indice, setIndice] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listaId = useId();
  const posicao = options.findIndex(o => o.value === value);
  const selecionado = options[posicao];
  const filtrados = useMemo(
    () => filtrarPorBusca(options, busca, o => [o.label, o.sub]),
    [options, busca],
  );
  const ativo = Math.min(indice, filtrados.length - 1);
  const opcaoId = aberto && ativo >= 0 ? `${listaId}-${ativo}` : undefined;

  useLayoutEffect(() => {
    if (opcaoId) document.getElementById(opcaoId)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [opcaoId, busca]);

  useLayoutEffect(() => {
    // O texto da busca não é o valor enviado pelo formulário.
    inputRef.current?.setCustomValidity(required && !value ? 'Selecione uma opção.' : '');
  }, [required, value]);

  function abrir(inicial = Math.max(0, posicao)) {
    if (aberto || disabled || inputRef.current?.matches(':disabled')) return;
    setIndice(inicial);
    setAberto(true);
    onOpenChange?.(true);
  }

  function fechar() {
    if (!aberto) return;
    setAberto(false);
    setBusca('');
    onOpenChange?.(false);
  }

  function selecionar(opt: SelectOpt) {
    onChange(opt.value);
    fechar();
  }

  function teclado(e: KeyboardEvent<HTMLInputElement>) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === 'Escape' && aberto) {
      e.preventDefault();
      e.stopPropagation();
      fechar();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || (e.key === ' ' && !aberto)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (!aberto) abrir();
      else if (filtrados[ativo]) selecionar(filtrados[ativo]);
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const n = filtrados.length;
      let proximo = Math.max(0, posicao);
      if (e.key === 'Home' || !n) proximo = 0;
      else if (e.key === 'End') proximo = n - 1;
      else if (aberto) {
        const passo = e.key === 'ArrowDown' ? 1 : -1;
        proximo = (ativo + passo + n) % n;
      } else if (!selecionado && e.key === 'ArrowUp') proximo = n - 1;
      if (aberto) setIndice(proximo);
      else abrir(proximo);
      return;
    }
    // A primeira letra substitui o rótulo inteiro. O navegador trata acentos e IME.
    if (!aberto && (e.key.length === 1 || e.key === 'Dead' || e.key === 'Backspace' || e.key === 'Delete')) {
      e.currentTarget.select();
      abrir(0);
    }
  }

  // Classes base do campo visível — min-h (não h fixo) para crescer quando o
  // valor selecionado é empilhado em 2 linhas (label + sub).
  const fundo = variante === 'filtro' ? 'bg-surface shadow-sm' : 'bg-bg';
  const base = `w-full min-h-10 rounded-xl border border-border ${fundo} text-sm transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20`;

  return (
    <div className={`relative ${className}`}>
      <div
        onMouseDown={e => { if (e.target !== inputRef.current) e.preventDefault(); }}
        onClick={() => {
          inputRef.current?.focus();
          abrir();
        }}
        className={`${base} relative flex items-center px-3.5 gap-2 select-none ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        } ${aberto ? 'border-accent ring-2 ring-accent/20' : ''}`}
      >
        {aberto && <Search size={14} aria-hidden className="text-text-4 flex-shrink-0" strokeWidth={2}/>}
        {/* O mesmo input recebe Tab, digitação e foco após selecionar ou cancelar. */}
        <input
          ref={inputRef}
          role="combobox"
          aria-label={nome}
          aria-expanded={aberto}
          aria-controls={aberto ? listaId : undefined}
          aria-activedescendant={opcaoId}
          aria-autocomplete="list"
          aria-required={required}
          aria-describedby={!aberto && selecionado?.sub ? `${listaId}-sub` : undefined}
          disabled={disabled}
          required={required && !value}
          autoComplete="off"
          placeholder={aberto ? 'Buscar...' : placeholder}
          value={aberto ? busca : selecionado?.label ?? ''}
          onPaste={e => { if (!aberto) e.currentTarget.select(); }}
          onChange={e => {
            abrir(0);
            setBusca(e.target.value);
            setIndice(0);
          }}
          onKeyDown={teclado}
          onBlur={fechar}
          className={aberto
            ? 'flex-1 min-w-0 bg-transparent outline-none text-sm text-text placeholder:text-text-4 cursor-text'
            : 'absolute inset-0 w-full h-full opacity-0 cursor-inherit'}
        />
        {!aberto && (
          <>
            {selecionado?.sub ? (
              <span data-testid="select-valor-empilhado" className="flex-1 min-w-0 flex flex-col justify-center py-1.5 leading-tight">
                <span aria-hidden className="truncate text-text text-sm font-medium">{selecionado.label}</span>
                <span id={`${listaId}-sub`} className="truncate text-text-3 text-xs">{selecionado.sub}</span>
              </span>
            ) : (
              <span aria-hidden className={`flex-1 truncate ${selecionado ? 'text-text font-medium' : 'text-text-4'}`}>
                {selecionado ? selecionado.label : placeholder}
              </span>
            )}
            <ChevronDown size={14} aria-hidden className="text-text-4 flex-shrink-0" strokeWidth={2}/>
          </>
        )}
      </div>

      {aberto && (
        <div id={listaId} role="listbox" aria-label={nome}
          className="absolute top-full left-0 right-0 mt-1 z-[60] bg-surface border border-border rounded-[10px] p-1 max-h-60 overflow-y-auto"
          style={{ boxShadow: '0 10px 28px rgba(30,14,61,0.14), 0 2px 6px rgba(30,14,61,0.06)' }}>
          {filtrados.length === 0 ? (
            <p role="status" className="px-4 py-3 text-sm text-text-4 text-center">Nenhum resultado</p>
          ) : filtrados.map((opt, i) => {
            const sel = opt.value === value;
            return (
              <button
                key={opt.value}
                id={`${listaId}-${i}`}
                type="button"
                role="option"
                aria-selected={sel}
                tabIndex={-1}
                onMouseDown={e => e.preventDefault()}
                onClick={() => selecionar(opt)}
                className={`w-full text-left px-2.5 py-2 rounded-md text-[13.5px] transition flex items-center gap-2 ${
                  i === ativo ? 'ring-1 ring-inset ring-accent bg-[var(--color-primary-soft)]' : 'hover:bg-bg'
                } ${sel ? 'text-primary font-medium' : 'text-text'}`}
              >
                <span className="flex-1 truncate">{opt.label}</span>
                {opt.sub && <span className="text-xs text-text-3 flex-shrink-0">{opt.sub}</span>}
                {sel && <Check size={12} aria-hidden className="text-primary flex-shrink-0" strokeWidth={2.5}/>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
