'use client';

/** Aba "Hoje" do Estoque: o que aconteceu (quatro botões), o que falta comprar e o que mexeu por último. */
import Link from 'next/link';
import { PackageMinus, PackagePlus, ShoppingBag, Trash2 } from 'lucide-react';
import { Sk } from '@/components/Skeleton';
import { formatarQuantidadeBR, statusEstoque } from '@shared/estoque';
import { sugestaoCompra } from '@shared/estoque-compra';
import { rotuloDataHoraBRT } from '@shared/periodos';
import type { MovimentoEstoque, ProdutoEstoque } from '@shared/estoque-consultas';

const PAINEL = 'rounded-[10px] border border-border bg-surface';
const ACAO = 'press flex items-center gap-3 p-3.5 text-left hover:bg-bg transition rounded-[10px] border border-border bg-surface';

export function HojeEstoque({ loading, alertas, semProdutos, movimentos, loadingMov, erroMov, compras, podeVender, onComprar, onSaida, onEntrada, onVerMovimentos }: {
  loading: boolean;
  alertas: ProdutoEstoque[];
  semProdutos: boolean;
  movimentos: MovimentoEstoque[];
  loadingMov: boolean;
  erroMov: string;
  /** Migration 112 aplicada: sem ela, "Comprei" vira a entrada simples. */
  compras: boolean;
  podeVender: boolean;
  onComprar: (iniciais: ProdutoEstoque[]) => void;
  onSaida: (grupo: 'uso' | 'perda') => void;
  onEntrada: () => void;
  onVerMovimentos: () => void;
}) {
  const falta = [...alertas].sort((a, b) =>
    Number(statusEstoque(b.estoque_atual, b.estoque_minimo) === 'critico') - Number(statusEstoque(a.estoque_atual, a.estoque_minimo) === 'critico')
    || a.nome.localeCompare(b.nome, 'pt-BR'));
  const conteudo = (Icone: typeof ShoppingBag, titulo: string, apoio: string, cor: string) => (
    <>
      <span className="w-10 h-10 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-primary-soft)', color: cor }}>
        <Icone size={18} strokeWidth={1.9}/>
      </span>
      <span className="min-w-0">
        <span className="block text-[14.5px] font-semibold text-text">{titulo}</span>
        <span className="block text-[12.5px] text-text-3">{apoio}</span>
      </span>
    </>
  );
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="O que aconteceu?">
        <h2 className="text-[15px] font-semibold text-text mb-2.5">O que aconteceu?</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button type="button" className={ACAO} disabled={loading} onClick={() => (compras ? onComprar([]) : onEntrada())}>
            {conteudo(PackagePlus, 'Comprei', compras ? 'Chegou produto: quantidade e quanto pagou' : 'Chegou produto', 'var(--color-green)')}
          </button>
          <button type="button" className={ACAO} disabled={loading} onClick={() => onSaida('uso')}>
            {conteudo(PackageMinus, 'Usei', 'Atendimento, limpeza, teste, uso pessoal', 'var(--color-primary)')}
          </button>
          {podeVender && (
            <Link href="/vendas" className={ACAO}>
              {conteudo(ShoppingBag, 'Vendi', 'Abre Vendas: recebe e baixa o estoque', 'var(--color-primary)')}
            </Link>
          )}
          <button type="button" className={ACAO} disabled={loading} onClick={() => onSaida('perda')}>
            {conteudo(Trash2, 'Perdi ou venceu', 'Venceu, quebrou, estragou ou sumiu', 'var(--color-rose)')}
          </button>
        </div>
      </section>

      <section aria-label="Precisa comprar">
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <h2 className="text-[15px] font-semibold text-text">Precisa comprar</h2>
          {compras && falta.length > 1 && (
            <button type="button" onClick={() => onComprar(falta)} className="text-[13px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
              Comprei a lista toda
            </button>
          )}
        </div>
        {loading ? <div className={`${PAINEL} p-4 flex flex-col gap-3`}>{[1, 2, 3].map(i => <Sk key={i} className="h-4 w-full"/>)}</div>
          : falta.length === 0 ? (
            <p className={`${PAINEL} px-4 py-5 text-[13.5px] text-text-3`}>
              {semProdutos ? 'Nenhum produto cadastrado ainda. Toque em "Comprei" ou cadastre na aba Produtos.' : 'Nada abaixo do mínimo. Está tudo em dia.'}
            </p>
          ) : (
            <ul className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
              {falta.map(p => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-semibold text-text break-words">{p.nome}</span>
                    <span className="block text-[12.5px]" style={{ color: 'var(--color-rose)' }}>
                      {p.estoque_atual <= 0 ? 'Acabou' : `Restam ${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}`}
                      <span className="text-text-3"> · compre {formatarQuantidadeBR(sugestaoCompra(p))} {p.unidade}</span>
                    </span>
                  </span>
                  {compras && (
                    <button type="button" onClick={() => onComprar([p])} aria-label={`Comprei ${p.nome}`}
                      className="h-9 px-3 rounded-lg border border-border text-[13px] font-medium text-text-2 hover:bg-bg transition">Comprei</button>
                  )}
                </li>
              ))}
            </ul>
          )}
      </section>

      <section aria-label="Últimas movimentações">
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <h2 className="text-[15px] font-semibold text-text">Últimas do mês</h2>
          <button type="button" onClick={onVerMovimentos} className="text-[13px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>Ver todas</button>
        </div>
        {loadingMov || loading ? <div className={`${PAINEL} p-4 flex flex-col gap-3`}>{[1, 2, 3].map(i => <Sk key={i} className="h-4 w-full"/>)}</div>
          : erroMov ? <p role="alert" className={`${PAINEL} px-4 py-5 text-[13.5px]`} style={{ color: 'var(--color-rose)' }}>{erroMov}</p>
          : movimentos.length === 0 ? <p className={`${PAINEL} px-4 py-5 text-[13.5px] text-text-3`}>Nenhuma movimentação neste mês.</p>
          : (
            <ul className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
              {movimentos.slice(0, 5).map(m => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-semibold text-text break-words">{m.produto?.nome ?? '—'}</span>
                    <span className="block text-[12px] text-text-3 break-words">{rotuloDataHoraBRT(m.created_at)} · {m.agendamento_id ? 'Via comanda' : (m.motivo || 'Registro manual')}</span>
                  </span>
                  <span className="text-[13.5px] font-semibold whitespace-nowrap tabular-nums"
                    style={{ color: m.tipo === 'entrada' ? 'var(--color-green)' : m.tipo === 'ajuste' ? 'var(--color-primary)' : 'var(--color-rose)' }}>
                    {m.tipo === 'entrada' ? '+' : m.tipo === 'ajuste' ? '=' : '−'}{formatarQuantidadeBR(m.quantidade)} {m.produto?.unidade ?? ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
