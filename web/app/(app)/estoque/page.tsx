'use client';

/**
 * @file estoque/page.tsx
 * Gestão de produtos e movimentações de estoque.
 *
 * ## Tabelas utilizadas
 * - `produtos`           — catálogo de produtos com estoque_atual e estoque_minimo
 * - `estoque_movimentos` — log de entradas/saídas (trigger no banco atualiza estoque_atual)
 *
 * ## Fluxo de movimentação
 * 1. Usuário clica em "Saída" ou "Entrada" na linha do produto → abre MovModal já nesse tipo
 * 2. Seleciona Entrada ou Saída + informa quantidade
 * 3. Ao confirmar: INSERT em estoque_movimentos
 *    → trigger `trg_atualizar_estoque` atualiza produtos.estoque_atual automaticamente
 *    → UI é atualizada localmente sem novo fetch
 *
 * ## Receita de insumos (servico_produtos)
 * Produtos também são debitados automaticamente ao concluir agendamentos
 * via ConsumoModal na página de Agenda. Ver agenda/page.tsx.
 *
 * ## Unidades especiais (pct e cx)
 * Quando unidade = 'pct' ou 'cx', o campo `qtd_por_unidade` indica
 * quantas unidades há dentro de cada pacote/caixa.
 * A tabela exibe "3 pct (36 un)" quando qtd_por_unidade > 1.
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus, Package2, AlertTriangle, DollarSign, Wallet,
  Search, Edit3, X, ArrowUp, ArrowDown, RefreshCw, Minus,
  ChevronLeft, ChevronRight, List, CalendarDays, Check, Trash2, Ruler,
} from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { definicaoEstoqueProdutos, definicaoEstoqueMovimentacoes } from '@shared/exportacao/estoque';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Sk } from '@/components/Skeleton';
import { Secret, PrivacyToggle } from '@/components/privacy';
import { SearchSelect } from '@/components/SearchSelect';
import { SmoothTabs } from '@/components/SmoothTabs';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import {
  CATEGORIAS_PRODUTO, rotuloStatusEstoque, statusEstoque, rotuloCategoriaProduto,
  unidadesParaSeletor, unidadePedeQtdPorUnidade, rotuloUnidade, montarProduto,
  parseQuantidadeBR, parseSaldoBR, formatarQuantidadeBR, resumoProdutos, resumoMovimentos, margemVenda,
} from '@shared/estoque';
import {
  carregarProdutosEstoque, carregarMovimentosMes, movimentarEstoque, carregarUnidadesVisiveis,
  type ProdutoEstoque, type MovimentoEstoque,
} from '@shared/estoque-consultas';
import { parseValorBR } from '@shared/comanda-fechamento';
import { chaveMesBRT, somarMeses, rotuloMesAno, rotuloDataHoraBRT } from '@shared/periodos';
import { usePermissoes } from '@/components/PermissoesProvider';
import { UnidadesModal } from './UnidadesModal';

const supabase = createClient();

// ── Types ─────────────────────────────────────────────────────

type Produto = ProdutoEstoque;
type MovItem = MovimentoEstoque;

// ── Constantes ────────────────────────────────────────────────

// Ordem alfabética por label (pt-BR) vem de CATEGORIAS_PRODUTO (shared); aqui só as cores
const CORES_CAT: Record<string, { cor: string; bg: string }> = {
  cilios:       { cor: '#4F46E5', bg: '#EEF2FF' },
  depilacao:    { cor: '#D4608A', bg: '#FDF0F5' },
  ferramentas:  { cor: '#0891B2', bg: '#ECFEFF' },
  higiene:      { cor: '#059669', bg: '#ECFDF5' },
  materiais:    { cor: '#92400E', bg: '#FEF3E2' },
  outros:       { cor: '#6B7280', bg: '#F3F4F6' },
  pele:         { cor: '#0D7E5F', bg: '#EAFAF5' },
  sobrancelhas: { cor: '#7C3AED', bg: '#F3EFFE' },
  unhas:        { cor: '#B45309', bg: '#FEF3E2' },
};
const CATS = CATEGORIAS_PRODUTO.map(c => ({ ...c, ...(CORES_CAT[c.key] ?? CORES_CAT.outros) }));
const CAT_MAP = Object.fromEntries(CATS.map(c => [c.key, c])) as Record<string, typeof CATS[0]>;

// ── Helpers ───────────────────────────────────────────────────

type StatusKey = 'ok' | 'baixo' | 'critico';

function getStatus(p: Produto): StatusKey {
  return statusEstoque(p.estoque_atual, p.estoque_minimo);
}

const STATUS_CFG: Record<StatusKey, { label: string; textClass: string; bgClass: string }> = {
  ok:      { label: rotuloStatusEstoque('ok'),     textClass: 'text-green',       bgClass: 'bg-green/10'  },
  baixo:   { label: rotuloStatusEstoque('baixo'),  textClass: 'text-amber-600',   bgClass: 'bg-amber-50'  },
  critico: { label: rotuloStatusEstoque('critico'), textClass: 'text-red',         bgClass: 'bg-red/10'    },
};

const inputClass  = "w-full h-10 px-3.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass  = "block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5";

// ── Modal: Novo / Editar produto ──────────────────────────────

type ProdutoModalState = { modo: 'criar' } | { modo: 'editar'; produto: Produto };

function ProdutoModal({ empresaId, state, visiveis, onClose, onSalvo, onExcluido }: {
  empresaId: string;
  state: ProdutoModalState;
  /** Unidades visíveis da empresa (null = padrão). */
  visiveis: string[] | null;
  onClose: () => void;
  onSalvo: (p: Produto) => void;
  onExcluido: (id: string) => void;
}) {
  useScrollLock();

  const ed = state.modo === 'editar' ? state.produto : null;

  const [nome,       setNome]       = useState(ed?.nome      ?? '');
  const [tipo,       setTipo]       = useState<'material' | 'venda'>(ed?.tipo ?? 'material');
  const [categoria,  setCategoria]  = useState<string>(ed?.categoria ?? 'outros');
  const [unidade,    setUnidade]    = useState(ed?.unidade   ?? unidadesParaSeletor(visiveis)[0] ?? 'un');
  const [qtdPorUn,   setQtdPorUn]   = useState((ed?.qtd_por_unidade ?? 1) > 1 ? formatarQuantidadeBR(ed!.qtd_por_unidade) : '');
  const [estAtual,   setEstAtual]   = useState(ed ? formatarQuantidadeBR(ed.estoque_atual)  : '0');
  const [estMin,     setEstMin]     = useState(ed ? formatarQuantidadeBR(ed.estoque_minimo) : '0');
  const [custo,      setCusto]      = useState(ed && ed.preco_custo > 0 ? String(ed.preco_custo) : '');
  const [precoVenda, setPrecoVenda] = useState(ed && ed.preco_venda > 0 ? String(ed.preco_venda) : '');
  const [salvando,   setSalvando]   = useState(false);
  const [erro,       setErro]       = useState('');
  const [confirmExcluir, setConfirmExcluir] = useState(false);
  const [excluindo,      setExcluindo]      = useState(false);

  async function salvar() {
    if (!nome.trim()) return;
    setErro(''); setSalvando(true);

    const r = montarProduto(
      { nome, tipo, categoria, unidade, qtdPorUnidade: qtdPorUn, estoqueAtual: estAtual, estoqueMinimo: estMin, precoCusto: custo, precoVenda },
      {
        empresaId,
        editando: !!ed,
        original: ed ? {
          estoque_atual: ed.estoque_atual, estoque_minimo: ed.estoque_minimo, qtd_por_unidade: ed.qtd_por_unidade,
          categoria: ed.categoria, preco_venda: ed.preco_venda,
        } : undefined,
      },
    );
    if ('erro' in r) { setErro(r.erro); setSalvando(false); return; }
    const payload = r.payload;

    if (ed) {
      const { data, error } = await supabase.from('produtos')
        .update(payload).eq('id', ed.id).eq('empresa_id', empresaId).select().single();
      setSalvando(false);
      // PGRST116 = nenhuma linha voltou do UPDATE (RLS sem estoque.acessar).
      if (error) { setErro(mensagemErroBanco(error.code === 'PGRST116' ? { code: '42501' } : error, 'salvar este produto')); return; }
      onSalvo(data as Produto);
    } else {
      const { data, error } = await supabase.from('produtos')
        .insert(payload).select().single();
      setSalvando(false);
      if (error) { setErro(mensagemErroBanco(error, 'cadastrar produto')); return; }
      onSalvo(data as Produto);
    }
  }

  async function excluir() {
    if (!ed) return;
    setExcluindo(true);
    const { data: apagados, error } = await supabase.from('produtos')
      .delete().eq('id', ed.id).eq('empresa_id', empresaId).select('id');
    // Erro = produto tem movimentações/vendas/comandas vinculadas (FK). 0 linhas sem erro = só a
    // dona apaga (RLS). Nos dois casos desativa em vez de excluir.
    if (error || !apagados || apagados.length === 0) {
      const { data: desativados, error: errDesativar } = await supabase.from('produtos')
        .update({ ativo: false }).eq('id', ed.id).eq('empresa_id', empresaId).select('id');
      setExcluindo(false);
      if (errDesativar || !desativados || desativados.length === 0) {
        setErro(mensagemErroBanco(errDesativar ?? { code: '42501' }, 'desativar este produto'));
        return;
      }
      setConfirmExcluir(false);
      onExcluido(ed.id);
      return;
    }
    setExcluindo(false);
    setConfirmExcluir(false);
    onExcluido(ed.id);
  }

  return (
    <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-lg max-h-[90dvh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <h2 className="font-serif text-xl text-text">
            {ed ? 'Editar produto' : 'Novo produto'}
          </h2>
          <button onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 flex flex-col gap-5">

          {/* Tipo de produto — Material ou Para venda */}
          <div>
            <label className={labelClass}>Tipo de produto *</label>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => setTipo('material')}
                className={`px-3 py-3.5 rounded-xl flex flex-col items-center justify-center gap-1.5 border-2 transition text-sm font-semibold leading-tight text-center ${
                  tipo === 'material'
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border text-text-3 hover:border-accent bg-bg'
                }`}>
                <Package2 size={18} strokeWidth={2}/>
                <span>Material / Insumo</span>
                <span className="text-[10.5px] font-normal opacity-70 leading-tight">Usado em atendimentos</span>
              </button>
              <button type="button" onClick={() => setTipo('venda')}
                className={`px-3 py-3.5 rounded-xl flex flex-col items-center justify-center gap-1.5 border-2 transition text-sm font-semibold leading-tight text-center ${
                  tipo === 'venda'
                    ? 'border-green bg-green/10 text-green'
                    : 'border-border text-text-3 hover:border-accent bg-bg'
                }`}>
                <DollarSign size={18} strokeWidth={2}/>
                <span>Para venda (PDV)</span>
                <span className="text-[10.5px] font-normal opacity-70 leading-tight">Revenda para clientes</span>
              </button>
            </div>
          </div>

          {/* Nome */}
          <div>
            <label className={labelClass}>Nome do produto *</label>
            <input value={nome} onChange={e => setNome(e.target.value)}
              placeholder={tipo === 'venda' ? 'Ex: Água de Coco 350ml' : 'Ex: Cola para cílios 5ml'}
              className={inputClass}/>
          </div>

          {/* Categoria */}
          <div>
            <label className={labelClass}>Categoria</label>
            <div className="flex flex-wrap gap-2">
              {CATS.map(c => {
                const ativo = categoria === c.key;
                return (
                  <button key={c.key} type="button" onClick={() => setCategoria(c.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                      !ativo ? 'border-border text-text-3 hover:border-accent bg-bg' : ''
                    }`}
                    style={ativo ? { backgroundColor: c.bg, borderColor: c.cor, color: c.cor } : undefined}>
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unidade */}
          <div>
            <label className={labelClass}>Unidade de medida</label>
            <div className="flex flex-wrap gap-2">
              {unidadesParaSeletor(visiveis, ed?.unidade).map(u => (
                <button key={u} type="button" onClick={() => setUnidade(u)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                    unidade === u
                      ? 'bg-primary-soft border-primary/30 text-primary'
                      : 'bg-bg border-border text-text-3 hover:border-accent'
                  }`}>
                  {rotuloUnidade(u) === u ? u : `${rotuloUnidade(u)} (${u})`}
                </button>
              ))}
            </div>
          </div>

          {/* Unidades por pacote/caixa — aparece quando a unidade é pacote ou caixa */}
          {unidadePedeQtdPorUnidade(unidade) && (
            <div className="bg-primary-soft/40 border border-primary/20 rounded-xl p-3.5 flex items-center gap-3">
              <div className="flex-1">
                <label className={labelClass}>Unidades por {unidade === 'cx' ? 'caixa' : 'pacote'}</label>
                <div className="flex items-center gap-2">
                  <input
                    value={qtdPorUn}
                    onChange={e => setQtdPorUn(e.target.value)}
                    inputMode="decimal"
                    placeholder="Ex: 12"
                    className={inputClass}
                  />
                  <span className="text-sm text-text-3 whitespace-nowrap flex-shrink-0">
                    un / {unidade === 'cx' ? 'cx' : 'pct'}
                  </span>
                </div>
              </div>
              {parseQuantidadeBR(qtdPorUn) > 0 && parseSaldoBR(estAtual) > 0 && (
                <div className="text-right flex-shrink-0">
                  <p className="text-xs text-text-4">Total</p>
                  <p className="text-sm font-bold text-primary">
                    {Math.round(parseSaldoBR(estAtual) * parseQuantidadeBR(qtdPorUn))} un
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Qtd atual + mínima */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Qtd. atual</label>
              <input value={estAtual} onChange={e => setEstAtual(e.target.value)}
                inputMode="decimal" placeholder="0" className={inputClass}/>
            </div>
            <div>
              <label className={labelClass}>Qtd. mínima</label>
              <input value={estMin} onChange={e => setEstMin(e.target.value)}
                inputMode="decimal" placeholder="0" className={inputClass}/>
              <p className="text-xs text-text-4 mt-1">Abaixo disso → alerta de reposição</p>
            </div>
          </div>

          {/* Custo unitário */}
          <div>
            <label className={labelClass}>
              Custo unitário <span className="text-text-4 normal-case font-normal">(opcional)</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
              <input value={custo} onChange={e => setCusto(e.target.value)}
                inputMode="decimal" placeholder="0,00" className={`${inputClass} pl-9`}/>
            </div>
          </div>

          {/* Preço de venda — só para tipo = 'venda' */}
          {tipo === 'venda' && (
            <div>
              <label className={labelClass}>
                Preço de venda *
                <span className="ml-1 text-green font-normal normal-case">(exibido no PDV)</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                <input value={precoVenda} onChange={e => setPrecoVenda(e.target.value)}
                  inputMode="decimal" placeholder="0,00" className={`${inputClass} pl-9`}/>
              </div>
              {margemVenda(parseValorBR(custo), parseValorBR(precoVenda)) !== null && (
                <p className="text-xs text-text-4 mt-1">
                  Margem: {margemVenda(parseValorBR(custo), parseValorBR(precoVenda))}%
                </p>
              )}
            </div>
          )}

          {erro && <p className="text-red text-sm">{erro}</p>}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-5 border-t border-border flex-shrink-0">
          {ed && (
            <button onClick={() => setConfirmExcluir(true)} title="Excluir produto" aria-label="Excluir produto"
              className="w-10 h-10 rounded-xl border border-border flex items-center justify-center text-text-4 hover:bg-rose-soft hover:border-rose/30 hover:text-rose transition flex-shrink-0">
              <Trash2 size={15}/>
            </button>
          )}
          <button onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
            Cancelar
          </button>
          <button onClick={salvar} disabled={!nome.trim() || salvando}
            className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-50">
            {salvando ? 'Salvando...' : ed ? 'Salvar alterações' : 'Cadastrar'}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmExcluir}
        title="Excluir produto?"
        message={`"${ed?.nome}" será removido do estoque. Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={excluindo}
        onConfirm={excluir}
        onCancel={() => setConfirmExcluir(false)}
      />
    </div>
  );
}

// ── Modal: Movimentação de estoque ────────────────────────────

/** Cartão do produto no topo da movimentação: deixa claro QUAL item está sendo movimentado. */
function ItemDaMovimentacao({ produto }: { produto: Produto }) {
  const cat = CAT_MAP[produto.categoria] ?? CAT_MAP['outros'];
  const minimo = Number(produto.estoque_minimo) || 0;
  const atual = Number(produto.estoque_atual) || 0;
  // Barra: o mínimo fica a 1/3 da largura (escala = 3× o mínimo); sem mínimo, a barra só aparece cheia.
  const escala = minimo > 0 ? minimo * 3 : Math.max(atual, 1);
  const pct = Math.max(0, Math.min(100, (atual / escala) * 100));
  const corBarra = minimo > 0 && atual <= minimo ? 'var(--color-amber)' : 'var(--color-green)';
  const dentro = unidadePedeQtdPorUnidade(produto.unidade) && produto.qtd_por_unidade > 1
    ? ` (${Math.round(atual * produto.qtd_por_unidade)} un)` : '';
  return (
    <div className="rounded-xl border border-border bg-bg px-3 py-3 flex gap-3">
      <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: cat.bg }}>
        <Package2 size={20} style={{ color: cat.cor }} strokeWidth={1.8}/>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-text truncate">{produto.nome}</p>
        <p className="text-xs text-text-4">{cat.label}{produto.tipo === 'venda' ? ' · vendido no PDV' : ''}</p>
        <div className="flex items-center justify-between mt-2 text-xs text-text-3">
          <span>Atual <strong className="text-text"><Secret>{formatarQuantidadeBR(atual)}</Secret> {produto.unidade}</strong>{dentro}</span>
          <span>mín. {minimo > 0 ? `${formatarQuantidadeBR(minimo)} ${produto.unidade}` : '—'}</span>
        </div>
        <div className="relative h-1.5 rounded-full mt-1.5" style={{ background: 'var(--color-bg2)' }}>
          <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: corBarra }}/>
          {minimo > 0 && <div className="absolute -top-0.5 -bottom-0.5 w-0.5" style={{ left: '33.33%', background: 'var(--color-amber)' }}/>}
        </div>
      </div>
    </div>
  );
}

function MovModal({ produto, tipoInicial = 'entrada', onClose, onSalvo }: {
  produto: Produto;
  tipoInicial?: 'entrada' | 'saida';
  onClose: () => void;
  onSalvo: (novoEstoque: number, tipo: 'entrada' | 'saida', qtd: number) => void;
}) {
  useScrollLock();

  const [tipo,     setTipo]     = useState<'entrada' | 'saida'>(tipoInicial);
  const [qtd,      setQtd]      = useState('');
  const [obs,      setObs]      = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');
  const [sucesso,  setSucesso]  = useState<{ tipo: 'entrada' | 'saida'; qtd: number; novoEstoque: number } | null>(null);

  const qtdNum = parseQuantidadeBR(qtd);
  const novoEstoque = tipo === 'entrada'
    ? produto.estoque_atual + qtdNum
    : produto.estoque_atual - qtdNum;

  /** Não fecha enquanto grava: o saldo da lista só atualiza pelo callback depois do sucesso. */
  const fechar = () => { if (!salvando) onClose(); };

  async function salvar() {
    if (qtdNum <= 0) { setErro('Informe uma quantidade válida.'); return; }
    if (tipo === 'saida' && qtdNum > produto.estoque_atual) {
      setErro(`Estoque insuficiente. Disponível: ${formatarQuantidadeBR(produto.estoque_atual)} ${produto.unidade}`);
      return;
    }
    setErro(''); setSalvando(true);

    // A função confere o saldo no banco e devolve o saldo real; o trigger atualiza produtos.estoque_atual
    try {
      const r = await movimentarEstoque(supabase, {
        empresaId: produto.empresa_id, produto, tipo, quantidade: qtdNum, motivo: obs,
      });
      // Mostra confirmação de sucesso antes de fechar o modal
      setSucesso({ tipo, qtd: qtdNum, novoEstoque: r.novoSaldo });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível movimentar o estoque.');
    } finally {
      setSalvando(false);
    }
  }

  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => onSalvo(sucesso.novoEstoque, sucesso.tipo, sucesso.qtd), 1300);
    return () => clearTimeout(t);
  }, [sucesso]);

  if (sucesso) {
    const cor = sucesso.tipo === 'entrada' ? 'var(--color-green)' : 'var(--color-red)';
    const bg  = sucesso.tipo === 'entrada' ? 'var(--color-green-soft)' : 'var(--color-red-soft)';
    return (
      <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm"/>
        <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-3 py-10 px-6">
          <div className="relative flex items-center justify-center" style={{ width: 64, height: 64 }}>
            <div className="bm-glow absolute inset-0 rounded-full blur-lg" style={{ background: bg }}/>
            <div className="relative flex items-center justify-center rounded-full"
              style={{ width: 64, height: 64, background: bg, animation: 'bm-pop .5s cubic-bezier(.2,.9,.3,1) both' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" style={{ strokeDasharray: 30, strokeDashoffset: 30, animation: 'bm-draw .55s .3s ease forwards' }}/>
              </svg>
            </div>
          </div>
          <p className="font-serif text-lg text-text">
            {sucesso.tipo === 'entrada' ? 'Entrada registrada!' : 'Saída registrada!'}
          </p>
          <p className="text-sm text-text-2 truncate max-w-full">{produto.nome}</p>
          <p className="text-xs text-text-4">
            {sucesso.tipo === 'entrada' ? '+' : '−'}{formatarQuantidadeBR(sucesso.qtd)} {produto.unidade} · Novo estoque: {formatarQuantidadeBR(sucesso.novoEstoque)} {produto.unidade}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={fechar}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="font-serif text-xl text-text">Movimentar estoque</h2>
            <p className="text-xs text-text-3 mt-0.5 truncate max-w-[220px]">{produto.nome}</p>
          </div>
          <button onClick={fechar}
            className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">

          {/* Tipo: entrada / saída */}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setTipo('entrada')}
              className={`h-12 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold border-2 transition ${
                tipo === 'entrada'
                  ? 'border-green bg-green/10 text-green'
                  : 'border-border text-text-3 hover:border-accent'
              }`}>
              <ArrowUp size={16} strokeWidth={2.5}/>
              Entrada
            </button>
            <button type="button" onClick={() => setTipo('saida')}
              className={`h-12 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold border-2 transition ${
                tipo === 'saida'
                  ? 'border-red bg-red/10 text-red'
                  : 'border-border text-text-3 hover:border-accent'
              }`}>
              <ArrowDown size={16} strokeWidth={2.5}/>
              Saída
            </button>
          </div>

          {/* Item à vista: categoria, saldo, mínimo e barra até o mínimo */}
          <ItemDaMovimentacao produto={produto}/>

          {/* Quantidade */}
          <div>
            <label className={labelClass}>Quantidade *</label>
            <div className="relative">
              <input value={qtd} onChange={e => setQtd(e.target.value)}
                inputMode="decimal" placeholder="0" autoFocus className={inputClass}/>
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm">
                {produto.unidade}
              </span>
            </div>
            {/* Atalhos: somam à quantidade digitada */}
            <div className="flex gap-2 mt-2">
              {[1, 5, 10].map(n => (
                <button key={n} type="button"
                  onClick={() => setQtd(formatarQuantidadeBR(Math.max(0, qtdNum) + n))}
                  className="h-8 px-3 rounded-full border border-border text-xs font-bold text-primary hover:bg-bg transition">
                  +{n}
                </button>
              ))}
            </div>
          </div>

          {/* Como fica o estoque depois */}
          {qtdNum > 0 && (
            <div className={`rounded-xl px-4 py-3 flex items-center justify-between ${
              novoEstoque < 0 ? 'bg-red/10' : novoEstoque <= produto.estoque_minimo && produto.estoque_minimo > 0 ? 'bg-amber/10' : tipo === 'entrada' ? 'bg-green/10' : 'bg-bg'
            }`}>
              <span className="text-sm text-text-3">Fica com</span>
              <span className={`font-bold text-base ${
                novoEstoque < 0 ? 'text-red' : novoEstoque <= produto.estoque_minimo && produto.estoque_minimo > 0 ? 'text-amber' : tipo === 'entrada' ? 'text-green' : 'text-text'
              }`}>
                <Secret>{formatarQuantidadeBR(produto.estoque_atual)}</Secret> → {formatarQuantidadeBR(novoEstoque)} {produto.unidade}
              </span>
            </div>
          )}

          {/* Motivo */}
          <div>
            <label className={labelClass}>
              Motivo <span className="text-text-4 normal-case font-normal">(opcional)</span>
            </label>
            <input value={obs} onChange={e => setObs(e.target.value)}
              placeholder="Ex: compra fornecedor / uso em atendimento" className={inputClass}/>
          </div>

          {erro && <p className="text-red text-sm">{erro}</p>}

          <div className="flex gap-3 mt-1">
            <button onClick={fechar}
              className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
              Cancelar
            </button>
            <button onClick={salvar} disabled={qtdNum <= 0 || salvando}
              className={`flex-1 h-10 rounded-xl text-white text-sm font-bold transition disabled:opacity-50 ${
                tipo === 'entrada' ? 'bg-green hover:opacity-90' : 'bg-red hover:opacity-90'
              }`}>
              {salvando ? 'Salvando...' : tipo === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Tela principal ────────────────────────────────────────────

export default function EstoquePage() {
  const empresaAtiva = useEmpresaAtiva();
  const { pode } = usePermissoes();

  // ── Estado: aba ───────────────────────────────────────────────
  const [aba, setAba] = useState<'produtos' | 'movimentacoes'>('produtos');

  // ── Estado: produtos ──────────────────────────────────────────
  const [produtos,  setProdutos]  = useState<Produto[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [busca,        setBusca]        = useState('');
  const [filtroCat,    setFiltroCat]    = useState<string | null>(null);
  const [filtroSt,     setFiltroSt]     = useState<'todos' | 'alertas'>('todos');
  const [filtroPorTipo,setFiltroPorTipo]= useState<'todos' | 'material' | 'venda'>('todos');
  const [modalProd, setModalProd] = useState<ProdutoModalState | null>(null);
  // Entrada/Saída abrem a mesma janela já no tipo escolhido na linha.
  const [modalMov,  setModalMov]  = useState<{ produto: Produto; tipo: 'entrada' | 'saida' } | null>(null);

  // ── Estado: unidades de medida (ajuste exige a migration 088) ──
  const [visiveis,           setVisiveis]           = useState<string[] | null>(null);
  const [unidadesDisponivel, setUnidadesDisponivel] = useState(false);
  const [modalUnidades,      setModalUnidades]      = useState(false);

  // ── Estado: movimentações ─────────────────────────────────────
  const [movimentos,   setMovimentos]   = useState<MovItem[]>([]);
  const [loadingMov,   setLoadingMov]   = useState(false);
  const [movCarregado, setMovCarregado] = useState(false);
  const [erroMov,      setErroMov]      = useState('');
  const [mesMov,       setMesMov]       = useState(() => chaveMesBRT(new Date()));
  const reqMov = useRef(0);
  const [filtroTipo,   setFiltroTipo]   = useState<'todos' | 'entrada' | 'saida'>('todos');
  const [filtroProdId, setFiltroProdId] = useState('');
  const [toast,        setToast]        = useState('');

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  // ── Carga inicial ─────────────────────────────────────────────
  async function carregarInicial() {
    setLoading(true); setErroCarga('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      if (!membro) return;
      setEmpresaId(membro.empresa_id);
      const [prods, un] = await Promise.all([
        carregarProdutosEstoque(supabase, membro.empresa_id),
        carregarUnidadesVisiveis(supabase, membro.empresa_id),
      ]);
      setProdutos(prods);
      setVisiveis(un.unidades);
      setUnidadesDisponivel(un.disponivel);
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar o estoque.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { carregarInicial(); }, []);

  // ── Busca movimentações (lazy — só ao abrir a aba) ────────────
  async function carregarMovimentos(empId: string, mes: string) {
    const req = ++reqMov.current;
    setLoadingMov(true); setErroMov('');
    try {
      const lista = await carregarMovimentosMes(supabase, empId, mes);
      if (req !== reqMov.current) return;
      setMovimentos(lista);
      setMovCarregado(true);
    } catch (e) {
      if (req !== reqMov.current) return;
      setMovimentos([]);
      setErroMov(e instanceof Error ? e.message : 'Não foi possível carregar as movimentações.');
    } finally {
      if (req === reqMov.current) setLoadingMov(false);
    }
  }

  function abrirAbaMovimentacoes() {
    setAba('movimentacoes');
    if (!movCarregado && empresaId) carregarMovimentos(empresaId, mesMov);
  }

  function abrirHistoricoProduto(p: Produto) {
    setFiltroProdId(p.id);
    setFiltroTipo('todos');
    abrirAbaMovimentacoes();
  }

  function navMes(dir: number) {
    const novo = somarMeses(mesMov, dir > 0 ? 1 : -1);
    if (novo > chaveMesBRT(new Date())) return;
    setMesMov(novo);
    setMovCarregado(false);
    if (empresaId) carregarMovimentos(empresaId, novo);
  }

  const alertas = useMemo(
    () => produtos.filter(p => getStatus(p) !== 'ok'),
    [produtos],
  );

  const resumo = useMemo(() => resumoProdutos(produtos), [produtos]);

  const filtrados = useMemo(() => {
    let r = produtos;
    if (busca.trim()) {
      const q = busca.trim().toLowerCase();
      r = r.filter(p =>
        p.nome.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        rotuloCategoriaProduto(p.categoria).toLowerCase().includes(q));
    }
    if (filtroCat) r = r.filter(p => p.categoria === filtroCat);
    if (filtroSt === 'alertas') r = r.filter(p => getStatus(p) !== 'ok');
    if (filtroPorTipo !== 'todos') r = r.filter(p => p.tipo === filtroPorTipo);
    return r;
  }, [produtos, busca, filtroCat, filtroSt, filtroPorTipo]);

  // Categorias que têm ao menos 1 produto (para filtros)
  const catsComProduto = CATS.filter(c => produtos.some(p => p.categoria === c.key));

  function onProdutoSalvo(p: Produto) {
    setProdutos(prev => {
      const existe = prev.find(x => x.id === p.id);
      if (existe) return prev.map(x => x.id === p.id ? p : x);
      return [...prev, p].sort(
        (a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'),
      );
    });
    setModalProd(null);
    setMovCarregado(false); // nome do produto nas movimentações pode ter mudado
  }

  function onProdutoExcluido(id: string) {
    const produto = produtos.find(p => p.id === id);
    setProdutos(prev => prev.filter(p => p.id !== id));
    setModalProd(null);
    showToast(`Produto excluído${produto ? ` — ${produto.nome}` : ''}`);
  }

  function onMovSalvo(produto: Produto, novoEstoque: number, tipo: 'entrada' | 'saida', qtd: number) {
    setProdutos(prev =>
      prev.map(p => p.id === produto.id ? { ...p, estoque_atual: novoEstoque } : p),
    );
    // Movimentações já carregadas ficam velhas: marca para recarregar (já, se a aba estiver visível)
    setMovCarregado(false);
    if (aba === 'movimentacoes' && empresaId) carregarMovimentos(empresaId, mesMov);
    setModalMov(null);
    showToast(
      tipo === 'entrada'
        ? `+${formatarQuantidadeBR(qtd)} ${produto.unidade} adicionados — ${produto.nome}`
        : `-${formatarQuantidadeBR(qtd)} ${produto.unidade} retirados — ${produto.nome}`
    );
  }

  // ── Movimentos filtrados ──────────────────────────────────────
  const movFiltrados = useMemo(() => {
    let r = movimentos;
    if (filtroTipo !== 'todos') r = r.filter(m => m.tipo === filtroTipo);
    if (filtroProdId) r = r.filter(m => m.produto_id === filtroProdId);
    return r;
  }, [movimentos, filtroTipo, filtroProdId]);

  // Nome do produto selecionado no filtro (aviso "Mostrando: ...")
  const produtoFiltradoNome = useMemo(
    () => produtos.find(p => p.id === filtroProdId)?.nome ?? '',
    [produtos, filtroProdId],
  );

  // Movimentos do mês recortados só por produto (independe do filtro de tipo),
  // para os KPIs mostrarem o total real de entradas/saídas do produto selecionado
  const movDoProduto = useMemo(
    () => filtroProdId ? movimentos.filter(m => m.produto_id === filtroProdId) : movimentos,
    [movimentos, filtroProdId],
  );

  const resumoMov = useMemo(() => resumoMovimentos(movDoProduto), [movDoProduto]);

  return (
    <div className="bm-page">
      {/* Toast de feedback */}
      {toast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-green text-white px-5 py-3 rounded-2xl shadow-lg font-semibold text-sm pointer-events-none">
          <Check size={16} strokeWidth={2.5}/> {toast}
        </div>
      )}

      {/* Header Bellamore */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6 bm-mobile-page-header">
        <div>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5, fontWeight: 700, color: 'var(--color-ink3)', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 2 }}>Insumos & produtos</p>
          <div className="flex items-center gap-3">
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(22px, 5.5vw, 30px)', fontWeight: 600, color: 'var(--color-ink)', letterSpacing: '-0.01em', lineHeight: 1.05 }}>Estoque</h1>
            <PrivacyToggle />
          </div>
        </div>
        <div className="flex gap-2 pt-1 bm-mobile-page-actions bm-mobile-stock-actions">
          {aba === 'produtos' && (
            <ExportButton
              disabled={loading || !!erroCarga}
              variant="mobileHeader"
              className="bm-mobile-header-export"
              definicao={definicaoEstoqueProdutos()}
              getLinhas={() => filtrados.map(p => ({ nome: p.nome, categoria: rotuloCategoriaProduto(p.categoria), unidade: p.unidade, estoqueAtual: p.estoque_atual, estoqueMinimo: p.estoque_minimo, precoCusto: p.preco_custo, status: rotuloStatusEstoque(getStatus(p)) }))}
            />
          )}
          {aba === 'movimentacoes' && (
            <ExportButton
              disabled={loadingMov || !!erroMov}
              variant="mobileHeader"
              className="bm-mobile-header-export"
              definicao={definicaoEstoqueMovimentacoes(mesMov)}
              getLinhas={() => movFiltrados.map(m => ({ criadoEm: m.created_at, produto: m.produto?.nome ?? '—', tipo: m.tipo, quantidade: m.quantidade, unidade: m.produto?.unidade ?? '', motivo: m.motivo }))}
            />
          )}
          {aba === 'produtos' && (
            <button onClick={() => { setFiltroProdId(''); abrirAbaMovimentacoes(); }}
              className="press flex items-center gap-2 px-4 h-10 rounded-2xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition"
              style={{ fontFamily: 'var(--font-sans)' }}>
              <CalendarDays size={15} strokeWidth={2}/> Histórico geral
            </button>
          )}
          {aba === 'produtos' && pode('estoque.acessar') && unidadesDisponivel && (
            <button onClick={() => setModalUnidades(true)}
              className="press flex items-center gap-2 px-4 h-10 rounded-2xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition"
              style={{ fontFamily: 'var(--font-sans)' }}>
              <Ruler size={15} strokeWidth={2}/> Unidades
            </button>
          )}
          {aba === 'produtos' && !erroCarga && (
            <button onClick={() => setModalProd({ modo: 'criar' })} className="press flex items-center gap-2 px-4 h-10 rounded-2xl text-white text-sm font-bold"
              style={{ background: 'var(--color-primary)', boxShadow: '0 6px 20px rgba(44,23,80,0.18)', fontFamily: 'var(--font-sans)' }}>
              <Plus size={15} strokeWidth={2.5}/> Novo produto
            </button>
          )}
        </div>
      </div>

      {/* Erro ao carregar o estoque */}
      {erroCarga && (
        <div className="flex items-center gap-3 bg-red-soft border border-red/20 rounded-2xl px-4 py-3 mb-5">
          <AlertTriangle size={18} className="text-red flex-shrink-0" strokeWidth={2}/>
          <p className="flex-1 min-w-0 text-sm font-semibold text-red">{erroCarga}</p>
          <button onClick={carregarInicial}
            className="text-xs font-semibold text-red hover:underline whitespace-nowrap flex-shrink-0">
            Tentar de novo
          </button>
        </div>
      )}

      {/* Tabs */}
      <SmoothTabs
        variant="underline"
        className="mb-6"
        tabs={[
          { key: 'produtos',      label: 'Produtos',      icon: Package2, activeColor: 'var(--color-primary)' },
          { key: 'movimentacoes', label: 'Movimentações', icon: List,     activeColor: 'var(--color-primary)' },
        ]}
        active={aba}
        onChange={key => key === 'movimentacoes' ? abrirAbaMovimentacoes() : setAba(key as 'produtos' | 'movimentacoes')}
      />

      {/* ── ABA: PRODUTOS ──────────────────────────────────────── */}
      {/* Banner de alertas */}
      {aba === 'produtos' && !loading && alertas.length > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 mb-5">
          <AlertTriangle size={18} className="text-amber-600 flex-shrink-0" strokeWidth={2}/>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-800">
              {alertas.length} {alertas.length === 1 ? 'produto precisa' : 'produtos precisam'} de reposição
            </p>
            <p className="text-xs text-amber-600 mt-0.5 truncate">
              {alertas.slice(0, 3).map(p => p.nome).join(', ')}
              {alertas.length > 3 ? ` e mais ${alertas.length - 3}` : ''}
            </p>
          </div>
          <button onClick={() => { setFiltroSt('alertas'); setFiltroCat(null); }}
            className="text-xs font-semibold text-amber-700 hover:underline whitespace-nowrap flex-shrink-0">
            Ver todos
          </button>
        </div>
      )}

      {aba === 'produtos' && <>
      {/* Stats (com erro de carga, só o banner) */}
      {erroCarga ? null : loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {[1,2,3,4].map(i => (
            <div key={i} className="bg-surface border border-border rounded-2xl p-4 shadow-sm flex items-center gap-3 min-w-0">
              <Sk className="w-9 h-9 rounded-xl flex-shrink-0"/>
              <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                <Sk className="h-5 w-1/3 max-w-[44px]"/>
                <Sk className="h-2.5 w-2/3 max-w-[100px]"/>
                <Sk className="h-2 w-1/2 max-w-[80px]"/>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {[
            { label: 'Materiais / Insumos',   value: String(resumo.materiais), sub: 'para atendimentos', icon: Package2,     color: 'var(--color-primary)', bg: 'var(--color-primary-soft)' },
            { label: 'Para venda (PDV)',       value: String(resumo.venda),    sub: 'para revenda',    icon: DollarSign,   color: 'var(--color-green)',   bg: 'var(--color-green-soft)'   },
            { label: 'Precisam de reposição',  value: String(resumo.alertas), sub: resumo.alertas > 0 ? 'estoque baixo' : 'tudo OK', icon: AlertTriangle, color: resumo.alertas > 0 ? 'var(--color-amber)' : 'var(--color-green)', bg: resumo.alertas > 0 ? 'var(--color-amber-soft)' : 'var(--color-green-soft)' },
            { label: 'Valor total em estoque', value: fmtBRL(resumo.valorTotal),     sub: 'custo de aquisição',  icon: Wallet,       color: 'var(--color-accent)',  bg: 'var(--color-accent-soft)'  },
          ].map(({ label, value, sub, icon: Icon, color, bg }, idx) => (
            <div key={label} className="bm-stagger"
              style={{ '--bm-i': idx, '--bm-step': '55ms', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 20, padding: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.04)', display: 'flex', alignItems: 'center', gap: 12 } as React.CSSProperties}>
              <div style={{ width: 36, height: 36, borderRadius: 12, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={16} style={{ color }} strokeWidth={2}/>
              </div>
              <div style={{ minWidth: 0 }}>
                <p className="whitespace-nowrap tabular-nums" style={{ fontSize: 'clamp(15px, 4.5vw, 20px)', fontWeight: 700, lineHeight: 1, color: 'var(--color-ink)', fontFamily: 'var(--font-sans)' }}><Secret>{value}</Secret></p>
                <p style={{ fontSize: 11.5, color: 'var(--color-ink3)', marginTop: 2, fontWeight: 500 }}>{label}</p>
                <p style={{ fontSize: 10, color: 'var(--color-ink4)', marginTop: 2 }} className="truncate">{sub}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filtro por tipo — Material vs Venda */}
      {!loading && (produtos.some(p => p.tipo === 'venda') || produtos.some(p => p.tipo === 'material')) && (
        <SmoothTabs
          variant="pill"
          className="mb-4"
          tabs={[
            { key: 'todos',    label: <>Todos <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-black/10">{produtos.length}</span></>, activeColor: 'var(--color-primary)' },
            { key: 'material', label: <>Materiais / Insumos <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-black/10">{produtos.filter(p => p.tipo === 'material').length}</span></>, activeColor: 'var(--color-primary)' },
            { key: 'venda',    label: <>Para venda (PDV) <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-black/10">{produtos.filter(p => p.tipo === 'venda').length}</span></>, activeColor: 'var(--color-green)' },
          ]}
          active={filtroPorTipo}
          onChange={key => { setFiltroPorTipo(key as 'todos' | 'material' | 'venda'); setFiltroCat(null); }}
        />
      )}

      {/* Busca + filtro status */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-4" strokeWidth={2}/>
          <input value={busca} onChange={e => setBusca(e.target.value)}
            placeholder="Buscar produto..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-border bg-surface text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition"/>
        </div>

        {/* Toggle Todos / Alertas */}
        <SmoothTabs
          variant="pill"
          className="flex-shrink-0"
          tabs={[
            { key: 'todos', label: 'Todos', activeColor: 'var(--color-primary)' },
            {
              key: 'alertas',
              label: (
                <span className="flex items-center gap-1.5">
                  <AlertTriangle size={13} strokeWidth={2}/> Alertas
                  {alertas.length > 0 && (
                    <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold bg-black/10">{alertas.length}</span>
                  )}
                </span>
              ),
              activeColor: '#D97706',
            },
          ]}
          active={filtroSt}
          onChange={key => setFiltroSt(key as 'todos' | 'alertas')}
        />
      </div>

      {/* Filtro por categoria */}
      {catsComProduto.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-5">
          <button onClick={() => setFiltroCat(null)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
              !filtroCat
                ? 'bg-primary-soft border-primary/30 text-primary'
                : 'bg-bg border-border text-text-3 hover:border-accent'
            }`}>
            Todas
          </button>
          {catsComProduto.map(c => {
            const ativo = filtroCat === c.key;
            return (
              <button key={c.key} onClick={() => setFiltroCat(ativo ? null : c.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  !ativo ? 'bg-bg border-border text-text-3 hover:border-accent' : ''
                }`}
                style={ativo ? { backgroundColor: c.bg, borderColor: c.cor, color: c.cor } : undefined}>
                {c.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Tabela */}
      {erroCarga ? null : loading ? (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="grid grid-cols-12 px-5 py-2.5 border-b border-border bg-bg">
            {['col-span-3','col-span-2','col-span-2','col-span-1','col-span-4'].map((c, i) => (
              <div key={i} className={c}><Sk className="h-3 w-16"/></div>
            ))}
          </div>
          {[1,2,3,4,5].map(i => (
            <div key={i} className="grid grid-cols-12 items-center px-5 py-3.5 border-b border-border last:border-0">
              <div className="col-span-3 flex items-center gap-3">
                <Sk className="w-7 h-7 rounded-lg flex-shrink-0"/>
                <div className="flex flex-col gap-1.5">
                  <Sk className="h-4 w-32"/>
                  <Sk className="h-3 w-16"/>
                </div>
              </div>
              <div className="col-span-2"><Sk className="h-5 w-14 rounded-full"/></div>
              <div className="col-span-2"><Sk className="h-4 w-12"/></div>
              <div className="col-span-1"><Sk className="h-4 w-10"/></div>
              <div className="col-span-4 flex justify-end gap-2">
                <Sk className="w-20 h-8 rounded-lg"/>
                <Sk className="w-24 h-8 rounded-lg"/>
                <Sk className="w-8 h-8 rounded-lg"/>
              </div>
            </div>
          ))}
        </div>
      ) : filtrados.length === 0 ? (
        <div className="text-center py-16 bg-surface border border-border rounded-2xl shadow-sm">
          <Package2 size={32} className="mx-auto mb-3 text-text-4" strokeWidth={1.5}/>
          <p className="text-text-3 text-sm mb-3">
            {busca || filtroCat || filtroSt === 'alertas'
              ? 'Nenhum produto encontrado com esses filtros.'
              : 'Nenhum produto cadastrado ainda.'}
          </p>
          {!busca && !filtroCat && filtroSt === 'todos' ? (
            <button onClick={() => setModalProd({ modo: 'criar' })}
              className="text-accent text-sm font-semibold hover:underline">
              + Cadastrar primeiro produto
            </button>
          ) : (
            <button
              onClick={() => { setBusca(''); setFiltroCat(null); setFiltroSt('todos'); }}
              className="text-accent text-sm font-semibold hover:underline">
              Limpar filtros
            </button>
          )}
        </div>
      ) : (<>
        {/* Celular/PWA: cartões (nome e saldo sempre à vista, Saída/Entrada grandes logo abaixo) */}
        <div className="md:hidden flex flex-col gap-2">
          {filtrados.map(p => {
            const status = getStatus(p);
            const cfg    = STATUS_CFG[status];
            const cat    = CAT_MAP[p.categoria] ?? CAT_MAP['outros'];
            return (
              <div key={p.id} className="bg-surface border border-border rounded-2xl p-3 shadow-sm flex flex-col gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: cat.bg }}>
                    <Package2 size={15} style={{ color: cat.cor }} strokeWidth={2}/>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-text truncate">{p.nome}</p>
                    <p className="text-xs text-text-4">
                      {cat.label} · mín. {p.estoque_minimo > 0 ? `${formatarQuantidadeBR(p.estoque_minimo)} ${p.unidade}` : '—'}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`text-sm font-bold ${status === 'critico' ? 'text-red' : status === 'baixo' ? 'text-amber-600' : 'text-text'}`}>
                      {formatarQuantidadeBR(Number(p.estoque_atual))} <span className="text-xs font-normal text-text-4">{p.unidade}</span>
                    </p>
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${cfg.bgClass} ${cfg.textClass}`}>{cfg.label}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setModalMov({ produto: p, tipo: 'saida' })} aria-label={`Registrar saída de ${p.nome}`}
                    className="flex-1 h-10 rounded-xl border flex items-center justify-center gap-1 text-sm font-bold"
                    style={{ background: 'var(--color-red-soft)', color: 'var(--color-red)', borderColor: 'color-mix(in srgb, var(--color-red) 25%, transparent)' }}>
                    <Minus size={15} strokeWidth={2.5}/> Saída
                  </button>
                  <button onClick={() => setModalMov({ produto: p, tipo: 'entrada' })} aria-label={`Registrar entrada de ${p.nome}`}
                    className="flex-1 h-10 rounded-xl border flex items-center justify-center gap-1 text-sm font-bold"
                    style={{ background: 'var(--color-green-soft)', color: 'var(--color-green)', borderColor: 'color-mix(in srgb, var(--color-green) 25%, transparent)' }}>
                    <Plus size={15} strokeWidth={2.5}/> Entrada
                  </button>
                  <button onClick={() => abrirHistoricoProduto(p)} aria-label={`Histórico de ${p.nome}`}
                    className="w-10 h-10 rounded-xl border border-border flex items-center justify-center text-text-3">
                    <CalendarDays size={15} strokeWidth={2}/>
                  </button>
                  <button onClick={() => setModalProd({ modo: 'editar', produto: p })} aria-label={`Editar ${p.nome}`}
                    className="w-10 h-10 rounded-xl border border-border flex items-center justify-center text-text-3">
                    <Edit3 size={15} strokeWidth={2}/>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="hidden md:block bg-surface border border-border rounded-2xl overflow-y-hidden shadow-sm overflow-x-auto max-md:shadow-[inset_-12px_0_12px_-12px_rgba(0,0,0,0.15)]">
          {/* Cabeçalho */}
          <div className="grid grid-cols-12 px-5 py-2.5 border-b border-border bg-bg text-xs font-semibold text-text-3 uppercase tracking-wide min-w-[720px]">
            <div className="col-span-3">Produto</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-2">Estoque</div>
            <div className="col-span-1">Mínimo</div>
            <div className="col-span-4 text-right">Ações</div>
          </div>

          {/* Linhas */}
          {filtrados.map((p, idx) => {
            const status = getStatus(p);
            const cfg    = STATUS_CFG[status];
            const cat    = CAT_MAP[p.categoria] ?? CAT_MAP['outros'];
            return (
              <div key={p.id}
                className={`bm-stagger grid grid-cols-12 items-center px-5 py-3.5 min-w-[720px] ${
                  idx < filtrados.length - 1 ? 'border-b border-border' : ''
                }`}
                style={{ '--bm-i': idx, '--bm-step': '40ms' } as React.CSSProperties}>

                {/* Nome + categoria */}
                <div className="col-span-3 flex items-center gap-3 min-w-0">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: cat.bg }}>
                    <Package2 size={13} style={{ color: cat.cor }} strokeWidth={2}/>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text truncate">{p.nome}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-xs text-text-4">{cat.label}</p>
                      {p.tipo === 'venda' && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-green/10 text-green border border-green/20">
                          PDV
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Status badge */}
                <div className="col-span-2">
                  <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bgClass} ${cfg.textClass}`}>
                    {cfg.label}
                  </span>
                </div>

                {/* Estoque atual */}
                <div className="col-span-2">
                  <span className={`text-sm font-bold ${
                    status === 'critico' ? 'text-red' : status === 'baixo' ? 'text-amber-600' : 'text-text'
                  }`}>
                    {formatarQuantidadeBR(Number(p.estoque_atual))}
                  </span>
                  <span className="text-xs text-text-4 ml-1">{p.unidade}</span>
                  {unidadePedeQtdPorUnidade(p.unidade) && p.qtd_por_unidade > 1 && (
                    <span className="text-xs text-text-4 ml-1">
                      ({Math.round(Number(p.estoque_atual) * p.qtd_por_unidade)} un)
                    </span>
                  )}
                </div>

                {/* Mínimo */}
                <div className="col-span-1">
                  <span className="text-sm text-text-3">
                    {p.estoque_minimo > 0 ? `${formatarQuantidadeBR(p.estoque_minimo)} ${p.unidade}` : '—'}
                  </span>
                </div>

                {/* Ações */}
                <div className="col-span-4 flex items-center justify-end gap-2">
                  <button onClick={() => abrirHistoricoProduto(p)} title="Ver histórico de movimentações deste produto"
                    className="h-8 px-3 rounded-lg border border-border flex items-center gap-1.5 text-text-3 text-xs font-semibold hover:bg-bg hover:text-text-2 hover:border-accent transition flex-shrink-0">
                    <CalendarDays size={13} strokeWidth={2}/>
                    Histórico
                  </button>
                  <button onClick={() => setModalMov({ produto: p, tipo: 'saida' })} title="Registrar saída de estoque"
                    aria-label={`Registrar saída de ${p.nome}`}
                    className="h-8 px-3 rounded-lg border flex items-center gap-1 text-xs font-bold transition flex-shrink-0 hover:opacity-90"
                    style={{ background: 'var(--color-red-soft)', color: 'var(--color-red)', borderColor: 'color-mix(in srgb, var(--color-red) 25%, transparent)' }}>
                    <Minus size={13} strokeWidth={2.5}/>
                    Saída
                  </button>
                  <button onClick={() => setModalMov({ produto: p, tipo: 'entrada' })} title="Registrar entrada de estoque"
                    aria-label={`Registrar entrada de ${p.nome}`}
                    className="h-8 px-3 rounded-lg border flex items-center gap-1 text-xs font-bold transition flex-shrink-0 hover:opacity-90"
                    style={{ background: 'var(--color-green-soft)', color: 'var(--color-green)', borderColor: 'color-mix(in srgb, var(--color-green) 25%, transparent)' }}>
                    <Plus size={13} strokeWidth={2.5}/>
                    Entrada
                  </button>
                  <button onClick={() => setModalProd({ modo: 'editar', produto: p })} title="Editar produto"
                    className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-text-4 hover:bg-bg hover:text-text-2 transition flex-shrink-0">
                    <Edit3 size={13} strokeWidth={2}/>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </>)}
      </>}

      {/* ── ABA: MOVIMENTAÇÕES ─────────────────────────────────── */}
      {aba === 'movimentacoes' && (
        <div>
          {/* Navegação de mês */}
          <div className="flex items-center justify-center mb-5">
            <div className="bg-surface border border-border rounded-[20px] flex items-center gap-2 px-3 py-2">
              <button onClick={() => navMes(-1)}
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-text-3 hover:bg-bg transition">
                <ChevronLeft size={16}/>
              </button>
              <span className="text-sm font-semibold text-center" style={{ minWidth: 160, color: 'var(--color-ink)' }}>
                {rotuloMesAno(mesMov)}
              </span>
              <button onClick={() => navMes(1)} disabled={mesMov >= chaveMesBRT(new Date())} aria-label="Próximo mês"
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-text-3 hover:bg-bg transition disabled:opacity-30 disabled:cursor-not-allowed">
                <ChevronRight size={16}/>
              </button>
            </div>
          </div>

          {/* Indicador de filtro por produto — deixa claro que os KPIs abaixo são só desse produto */}
          {filtroProdId && produtoFiltradoNome && (
            <div className="flex items-center justify-center gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary-soft border border-primary/20 px-3 py-1.5 rounded-full">
                <Search size={12} strokeWidth={2}/>
                Mostrando: {produtoFiltradoNome}
                <button onClick={() => setFiltroProdId('')} className="hover:opacity-70 transition" title="Limpar filtro de produto">
                  <X size={12} strokeWidth={2.5}/>
                </button>
              </span>
            </div>
          )}

          {erroMov && (
            <div className="flex items-center gap-3 bg-red-soft border border-red/20 rounded-2xl px-4 py-3 mb-5">
              <AlertTriangle size={18} className="text-red flex-shrink-0" strokeWidth={2}/>
              <p className="flex-1 min-w-0 text-sm font-semibold text-red">{erroMov}</p>
              <button onClick={() => empresaId && carregarMovimentos(empresaId, mesMov)}
                className="text-xs font-semibold text-red hover:underline whitespace-nowrap flex-shrink-0">
                Tentar de novo
              </button>
            </div>
          )}

          {/* KPIs do mês (com erro, só o banner: não afirmar "mês vazio") */}
          {erroMov ? null : loadingMov ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-5">
              {[1,2,3].map(i => (
                <div key={i} className="bg-surface border border-border rounded-2xl p-4 shadow-sm flex items-center gap-3">
                  <Sk className="w-9 h-9 rounded-xl flex-shrink-0"/>
                  <div className="flex flex-col gap-2 flex-1"><Sk className="h-5 w-10"/><Sk className="h-3 w-20"/></div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-5">
              {[
                { label: 'Saídas no mês',   value: resumoMov.saidas,   sub: `${formatarQuantidadeBR(resumoMov.qtdSaidas)} unid. total`,  icon: ArrowDown, color: 'var(--color-rose)',    bg: 'var(--color-rose-soft)'    },
                { label: 'Entradas no mês', value: resumoMov.entradas, sub: `${formatarQuantidadeBR(resumoMov.qtdEntradas)} unid. total`, icon: ArrowUp,   color: 'var(--color-green)',   bg: 'var(--color-green-soft)'   },
                { label: 'Total registros', value: resumoMov.total,                                    sub: 'entradas + saídas',                       icon: List,      color: 'var(--color-primary)', bg: 'var(--color-primary-soft)' },
              ].map(({ label, value, sub, icon: Icon, color, bg }, idx) => (
                <div key={label} className="bm-stagger"
                  style={{ '--bm-i': idx, '--bm-step': '55ms', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 20, padding: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.04)', display: 'flex', alignItems: 'center', gap: 12 } as React.CSSProperties}>
                  <div style={{ width: 36, height: 36, borderRadius: 12, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={16} style={{ color }} strokeWidth={2}/>
                  </div>
                  <div>
                    <p className="whitespace-nowrap tabular-nums" style={{ fontSize: 'clamp(15px, 4.5vw, 20px)', fontWeight: 700, lineHeight: 1, color: 'var(--color-ink)', fontFamily: 'var(--font-sans)' }}><Secret>{value}</Secret></p>
                    <p style={{ fontSize: 11.5, color: 'var(--color-ink3)', marginTop: 2, fontWeight: 500 }}>{label}</p>
                    <p style={{ fontSize: 10, color: 'var(--color-ink4)', marginTop: 2 }}>{sub}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Filtros */}
          <div className="flex items-center gap-3 mb-5">
            {/* Toggle tipo */}
            <div className="flex rounded-xl border border-border overflow-hidden bg-surface text-sm flex-shrink-0">
              {([
                { key: 'todos',   label: 'Todos'    },
                { key: 'entrada', label: '↑ Entradas' },
                { key: 'saida',   label: '↓ Saídas'  },
              ] as const).map(({ key, label }, idx) => (
                <button key={key} onClick={() => setFiltroTipo(key)}
                  className={`px-3.5 h-10 font-semibold transition ${idx > 0 ? 'border-l border-border' : ''} ${
                    filtroTipo === key
                      ? key === 'entrada' ? 'bg-green text-white'
                      : key === 'saida'   ? 'bg-red text-white'
                      : 'bg-primary text-white'
                      : 'text-text-3 hover:text-text-2'
                  }`}>
                  {label}
                </button>
              ))}
            </div>

            {/* Filtro por produto */}
            <div className="flex-1">
              <SearchSelect
                options={[
                  { value: '', label: 'Todos os produtos' },
                  ...produtos.map(p => ({ value: p.id, label: p.nome, sub: p.unidade })),
                ]}
                value={filtroProdId}
                onChange={setFiltroProdId}
                placeholder="Filtrar por produto..."
              />
            </div>
          </div>

          {/* Tabela de movimentações */}
          {erroMov ? null : loadingMov ? (
            <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
              <div className="grid grid-cols-12 px-5 py-2.5 border-b border-border bg-bg">
                {['col-span-2','col-span-3','col-span-2','col-span-2','col-span-2','col-span-1'].map((c, i) => (
                  <div key={i} className={c}><Sk className="h-3 w-16"/></div>
                ))}
              </div>
              {[1,2,3,4,5].map(i => (
                <div key={i} className="grid grid-cols-12 items-center px-5 py-3.5 border-b border-border last:border-0 gap-2">
                  <div className="col-span-2"><Sk className="h-4 w-20"/></div>
                  <div className="col-span-3"><Sk className="h-4 w-28"/></div>
                  <div className="col-span-2"><Sk className="h-5 w-16 rounded-full"/></div>
                  <div className="col-span-2"><Sk className="h-4 w-12"/></div>
                  <div className="col-span-2"><Sk className="h-4 w-24"/></div>
                  <div className="col-span-1"><Sk className="h-4 w-12"/></div>
                </div>
              ))}
            </div>
          ) : movFiltrados.length === 0 ? (
            <div className="text-center py-16 bg-surface border border-border rounded-2xl shadow-sm">
              <List size={32} className="mx-auto mb-3 text-text-4" strokeWidth={1.5}/>
              <p className="text-text-3 text-sm">
                {movimentos.length === 0
                  ? 'Nenhuma movimentação registrada neste mês.'
                  : 'Nenhuma movimentação encontrada com esses filtros.'}
              </p>
              {movimentos.length > 0 && (
                <button onClick={() => { setFiltroTipo('todos'); setFiltroProdId(''); }}
                  className="text-accent text-sm font-semibold hover:underline mt-2">
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
              {/* Cabeçalho */}
              <div className="grid grid-cols-12 px-5 py-2.5 border-b border-border bg-bg text-xs font-semibold text-text-3 uppercase tracking-wide">
                <div className="col-span-2">Data</div>
                <div className="col-span-3">Produto</div>
                <div className="col-span-2">Tipo</div>
                <div className="col-span-2">Quantidade</div>
                <div className="col-span-3">Motivo / Origem</div>
              </div>

              {/* Linhas */}
              {movFiltrados.map((m, idx) => {
                const isEntrada = m.tipo === 'entrada';
                const isAjuste  = m.tipo === 'ajuste';
                const [diaMes, hora] = rotuloDataHoraBRT(m.created_at).split(' às ');
                return (
                  <div key={m.id}
                    className={`grid grid-cols-12 items-center px-5 py-3.5 ${
                      idx < movFiltrados.length - 1 ? 'border-b border-border' : ''
                    }`}>

                    {/* Data */}
                    <div className="col-span-2">
                      <p className="text-sm font-semibold text-text">{diaMes}</p>
                      <p className="text-xs text-text-4">{hora}</p>
                    </div>

                    {/* Produto */}
                    <div className="col-span-3 min-w-0">
                      <p className="text-sm text-text font-medium truncate">{m.produto?.nome ?? '—'}</p>
                    </div>

                    {/* Tipo badge */}
                    <div className="col-span-2">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                        isEntrada ? 'bg-green/10 text-green'
                        : isAjuste ? 'bg-primary-soft text-primary'
                        : 'bg-red/10 text-red'
                      }`}>
                        {isEntrada ? <ArrowUp size={10} strokeWidth={2.5}/> : isAjuste ? <RefreshCw size={10} strokeWidth={2}/> : <ArrowDown size={10} strokeWidth={2.5}/>}
                        {isEntrada ? 'Entrada' : isAjuste ? 'Ajuste' : 'Saída'}
                      </span>
                    </div>

                    {/* Quantidade */}
                    <div className="col-span-2">
                      <span className={`text-sm font-bold ${
                        isEntrada ? 'text-green' : isAjuste ? 'text-primary' : 'text-red'
                      }`}>
                        {isEntrada ? '+' : isAjuste ? '=' : '−'}{formatarQuantidadeBR(Number(m.quantidade))}
                      </span>
                      <span className="text-xs text-text-4 ml-1">{m.produto?.unidade ?? ''}</span>
                    </div>

                    {/* Motivo / Origem */}
                    <div className="col-span-3 min-w-0">
                      {m.agendamento_id ? (
                        <span className="inline-flex items-center gap-1 text-xs text-primary bg-primary-soft px-2 py-0.5 rounded-lg font-semibold">
                          <CalendarDays size={10} strokeWidth={2}/>
                          Via comanda
                        </span>
                      ) : (
                        <span className="text-xs text-text-4 italic">
                          {m.motivo || 'Registro manual'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modais */}
      {modalProd && empresaId && (
        <ProdutoModal
          empresaId={empresaId}
          state={modalProd}
          visiveis={visiveis}
          onClose={() => setModalProd(null)}
          onSalvo={onProdutoSalvo}
          onExcluido={onProdutoExcluido}/>
      )}
      {modalUnidades && empresaId && (
        <UnidadesModal
          empresaId={empresaId}
          visiveis={visiveis}
          onClose={() => setModalUnidades(false)}
          onSalvo={lista => { setVisiveis(lista); setModalUnidades(false); showToast('Unidades atualizadas'); }}/>
      )}
      {modalMov && (
        <MovModal
          produto={modalMov.produto}
          tipoInicial={modalMov.tipo}
          onClose={() => setModalMov(null)}
          onSalvo={(novoEst, tipo, qtd) => onMovSalvo(modalMov.produto, novoEst, tipo, qtd)}/>
      )}
    </div>
  );
}
