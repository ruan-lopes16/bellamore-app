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

import { useState, useRef, useEffect } from 'react';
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
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef      = useRef<HTMLDivElement>(null);
  // Posição do menu na tela (fixed): o menu vai para um portal no <body>, em camada própria,
  // para nunca ficar atrás de textos ou cards da página (padrão do dono, 2026-12).
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  function medir() {
    const r = containerRef.current?.getBoundingClientRect();
    return r ? { top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) } : null;
  }

  // Menu aberto acompanha rolagem e redimensionamento (posição fixed).
  useEffect(() => {
    if (!open) return;
    const posicionar = () => setPos(medir());
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true);
    return () => {
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
    };
  }, [open]);

  // Fecha ao clicar fora (do botão e do menu) ou com Esc
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const alvo = e.target as Node;
      if (containerRef.current?.contains(alvo) || menuRef.current?.contains(alvo)) return;
      setOpen(false);
    }
    function handleKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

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
    }
  }

  const btnCls = variant === 'icone'
    ? 'flex items-center justify-center w-10 h-10 rounded-full border border-border bg-surface text-text-2 hover:border-accent hover:text-accent transition disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0'
    : `flex items-center gap-2 h-10 px-4 rounded-xl border border-border bg-surface text-text-2 text-sm font-semibold hover:border-accent hover:text-accent transition disabled:opacity-50 disabled:cursor-not-allowed ${
    variant === 'mobileHeader' ? 'bm-mobile-header-export-button' : ''
  }`;

  const iconSize = 15;

  return (
    <div ref={containerRef} className={`relative ${className ?? ''}`}>
      <button
        type="button"
        onClick={() => { if (!open) setPos(medir()); setOpen(v => !v); }}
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

      {open && pos && createPortal(
        <div ref={menuRef} role="menu"
          className="fixed w-48 bg-surface border border-border rounded-xl overflow-hidden"
          style={{ top: pos.top, right: pos.right, zIndex: 1000, boxShadow: '0 12px 32px rgba(44,23,80,0.18)' }}>
          <button
            onClick={() => handleExport('xlsx')}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-text-2 hover:bg-bg hover:text-text transition text-left"
          >
            <FileSpreadsheet size={15} className="text-green flex-shrink-0"/>
            Excel (.xlsx)
          </button>
          <div className="h-px bg-border mx-3"/>
          <button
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
