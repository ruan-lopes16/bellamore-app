'use client';

/**
 * @file ExportButton.tsx
 * Botão dropdown de exportação reutilizável.
 *
 * Renderiza um botão "Exportar ▾" que abre um mini-menu com
 * as opções Excel (.xlsx) e PDF (.pdf).
 *
 * @example
 * <ExportButton definicao={definicaoClientes()} getLinhas={() => linhas} />
 */

import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import type { DefinicaoExportacao } from '@shared/exportacao/tipos';
import { exportToXLSX, exportToPDF } from '@/lib/export';

interface ExportButtonProps<T> {
  /** Colunas, título e nome do arquivo (shared/exportacao). */
  definicao: DefinicaoExportacao<T>;
  /** Linhas padrão no momento do clique (mesmo array exibido na tela). */
  getLinhas: () => T[];
  /** Ajusta a aparencia do botao quando ele ocupa o canto do cabecalho mobile. */
  variant?: 'default' | 'mobileHeader' | 'icone';
  /** Classes aplicadas ao contêiner, úteis para o posicionamento responsivo. */
  className?: string;
  /** Desliga o botão enquanto a carga dos dados exportados está com erro ou carregando. */
  disabled?: boolean;
}

export function ExportButton<T>({
  definicao,
  getLinhas,
  variant = 'default',
  className,
  disabled = false,
}: ExportButtonProps<T>) {
  const [open,      setOpen]      = useState(false);
  const [loading,   setLoading]   = useState<'xlsx' | 'pdf' | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const ultima = useRef(false);
  const menuRef      = useRef<HTMLDivElement>(null);
  // Posição do menu na tela (fixed): o menu vai para um portal no <body>, em camada própria,
  // para nunca ficar atrás de textos ou cards da página (padrão do dono, 2026-12).
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const gatilho = botao.current;
    if (!open || !menu || !gatilho) return;
    // Com zoom ou perto da borda, abre acima e mantém ambas as opções visíveis.
    const posicionar = () => {
      const r = gatilho.getBoundingClientRect();
      const maxY = window.innerHeight - menu.offsetHeight - 8;
      const y = r.bottom + 6 <= maxY ? r.bottom + 6 : r.top - menu.offsetHeight - 6;
      menu.style.top = Math.max(8, Math.min(y, maxY)) + 'px';
      menu.style.left = Math.max(8, Math.min(r.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    };
    posicionar();
    const itens = menu.querySelectorAll('button');
    itens[ultima.current ? itens.length - 1 : 0]?.focus();
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true);
    return () => {
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
    };
  }, [open]);

  // O menu vive no portal. Ao sair com Tab, a ordem continua junto ao botão.
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      const alvo = e.target as Node;
      if (botao.current?.contains(alvo) || menuRef.current?.contains(alvo)) return;
      setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  function navegar(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      botao.current?.focus({ preventScroll: true });
      setOpen(false);
      return;
    }
    if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const itens = [...e.currentTarget.querySelectorAll('button')];
    const i = itens.findIndex(item => item === document.activeElement);
    const passo = e.key === 'ArrowDown' ? 1 : -1;
    const proximo = e.key === 'Home' ? 0 : e.key === 'End' ? itens.length - 1 : (i + passo + itens.length) % itens.length;
    itens[proximo]?.focus();
  }

  async function handleExport(tipo: 'xlsx' | 'pdf') {
    setLoading(tipo);
    setOpen(false);
    const linhas = getLinhas();
    try {
      if (tipo === 'xlsx') {
        await exportToXLSX(definicao, linhas);
      } else {
        await exportToPDF(definicao, linhas);
      }
    } catch (e) {
      console.error('Falha ao exportar', e);
      alert(`Não foi possível exportar: ${e instanceof Error ? e.message : 'erro desconhecido'}`);
    } finally {
      setLoading(null);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) botao.current?.focus({ preventScroll: true });
      });
    }
  }

  const btnCls = variant === 'icone'
    ? 'flex items-center justify-center w-10 h-10 rounded-full border border-border bg-surface text-text-2 hover:border-accent hover:text-accent transition disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0'
    : `flex items-center gap-2 h-10 px-4 rounded-xl border border-border bg-surface text-text-2 text-sm font-semibold hover:border-accent hover:text-accent transition disabled:opacity-50 disabled:cursor-not-allowed ${
    variant === 'mobileHeader' ? 'bm-mobile-header-export-button' : ''
  }`;

  const iconSize = 15;

  return (
    <div className={`relative ${className ?? ''}`}>
      <button
        ref={botao}
        type="button"
        onClick={() => { ultima.current = false; setOpen(v => !v); }}
        onKeyDown={e => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          ultima.current = e.key === 'ArrowUp';
          setOpen(true);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Exportar"
        disabled={!!loading || disabled}
        className={btnCls}
      >
        {loading ? (
          <Loader2 size={iconSize} className="animate-spin"/>
        ) : (
          <Download size={iconSize}/>
        )}
        <span className={variant === 'icone' ? 'sr-only' : ''}>{loading ? 'Exportando...' : 'Exportar'}</span>
        {!loading && variant !== 'icone' && (
          <svg width="10" height="10" viewBox="0 0 10 10" className="opacity-50">
            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
          </svg>
        )}
      </button>

      {open && createPortal(
        <div ref={menuRef} role="menu" aria-label="Formato da exportação" onKeyDown={navegar}
          className="fixed w-48 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] bg-surface border border-border rounded-xl overflow-auto"
          style={{ zIndex: 1000, boxShadow: '0 12px 32px rgba(44,23,80,0.18)' }}>
          <button type="button" role="menuitem" tabIndex={-1}
            onClick={() => handleExport('xlsx')}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-text-2 hover:bg-bg hover:text-text transition text-left"
          >
            <FileSpreadsheet size={15} className="text-green flex-shrink-0"/>
            Excel (.xlsx)
          </button>
          <div className="h-px bg-border mx-3"/>
          <button type="button" role="menuitem" tabIndex={-1}
            onClick={() => handleExport('pdf')}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-text-2 hover:bg-bg hover:text-text transition text-left"
          >
            <FileText size={15} className="text-red flex-shrink-0"/>
            PDF (.pdf)
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
