'use client';

/**
 * @file estoque/page.tsx
 * Gestão de produtos e movimentações de estoque.
 *
 * ## Tabelas utilizadas
 * - `produtos`           — catálogo de produtos com estoque_atual e estoque_minimo
 * - `estoque_movimentos` — log de entradas/saídas (trigger no banco atualiza estoque_atual)
 *
 * ## Abas
 * - Hoje          — Comprei, Usei, Vendi, Perdi ou venceu + lista de compras (HojeEstoque)
 * - Produtos      — cadastro e movimentação por produto
 * - Dinheiro      — parado, pago, a pagar e para onde foi (DinheiroEstoque; exige financeiro.ver)
 * - Movimentações — histórico do mês
 *
 * ## Fluxo de movimentação
 * 1. "Saída"/"Entrada" na linha do produto, ou "Usei"/"Perdi" em Hoje → abre MovModal já nesse tipo
 * 2. Informa quantidade; na saída, o motivo é obrigatório (shared/estoque-motivos.ts). "Vendi" leva
 *    para Vendas: saída avulsa ficaria fora do faturamento
 * 3. Ao confirmar: INSERT em estoque_movimentos (funções das migrations 088 e 112)
 *    → trigger `trg_atualizar_estoque` atualiza produtos.estoque_atual automaticamente
 *    → UI é atualizada localmente sem novo fetch
 *
 * ## Compra
 * "Comprei" (CompraModal) grava entrada, custo médio e despesa numa função só (112).
 *
 * ## Unidades especiais (pct e cx)
 * Quando unidade = 'pct' ou 'cx', o campo `qtd_por_unidade` indica
 * quantas unidades há dentro de cada pacote/caixa.
 * A tabela exibe "3 pct (36 un)" quando qtd_por_unidade > 1.
 */

import { ModalTeclado } from '@/components/ModalTeclado';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useEffectEvent, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Package2, DollarSign,
  Search, Edit3, X, ArrowUp, ArrowDown, ChevronDown,
  CalendarDays, Check, Trash2, Ruler,
} from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { definicaoEstoqueProdutos, definicaoEstoqueMovimentacoes } from '@shared/exportacao/estoque';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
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
  carregarComprasDisponiveis, registrarSaida,
  type ProdutoEstoque, type MovimentoEstoque,
} from '@shared/estoque-consultas';
import { GRUPOS_MOTIVO, MOTIVOS_SAIDA, erroMotivoSaida, type GrupoMotivo, type MotivoSaida } from '@shared/estoque-motivos';
import { parseValorBR } from '@shared/comanda-fechamento';
import { chaveMesBRT, somarMeses, rotuloMesAno, rotuloDataHoraBRT } from '@shared/periodos';
import { usePermissoes } from '@/components/PermissoesProvider';
import { UnidadesModal } from './UnidadesModal';
import { CompraModal } from './CompraModal';
import { HojeEstoque } from './HojeEstoque';
import { DinheiroEstoque } from './DinheiroEstoque';
import { SucessoCheck } from '@/components/SucessoCheck';
import { SeletorIconeProduto } from '@/components/IconeProduto';
import { camposIcone, erroIconeSemColuna, type EscolhaIcone } from '@shared/icone-produto';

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

const inputClass  = "w-full h-10 px-3.5 rounded-lg border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass  = "block text-[12.5px] font-medium text-text-2 mb-1.5";

const PAINEL = 'rounded-[10px] border border-border bg-surface';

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
  const [icone,      setIcone]      = useState<EscolhaIcone>({ icone: ed?.icone ?? null, icone_cor: ed?.icone_cor ?? null });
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
    const payload = { ...r.payload, ...(tipo === 'venda' ? camposIcone(icone, ed) : {}) };

    if (ed) {
      const { data, error } = await supabase.from('produtos')
        .update(payload).eq('id', ed.id).eq('empresa_id', empresaId).select().single();
      setSalvando(false);
      // PGRST116 = nenhuma linha voltou do UPDATE (RLS sem estoque.acessar).
      if (error) { setErro(erroIconeSemColuna(error) ?? mensagemErroBanco(error.code === 'PGRST116' ? { code: '42501' } : error, 'salvar este produto')); return; }
      onSalvo(data as Produto);
    } else {
      const { data, error } = await supabase.from('produtos')
        .insert(payload).select().single();
      setSalvando(false);
      if (error) { setErro(erroIconeSemColuna(error) ?? mensagemErroBanco(error, 'cadastrar produto')); return; }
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
    <ModalTeclado aria-label="Produto" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose}/>
      <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-lg max-h-[90dvh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-[17px] font-semibold text-text">
            {ed ? 'Editar produto' : 'Novo produto'}
          </h2>
          <button onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition" aria-label="Fechar">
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

          {tipo === 'venda' && (
            <div>
              <p className={labelClass}>Ícone no PDV</p>
              <SeletorIconeProduto nome={nome} valor={icone} onChange={setIcone}/>
            </div>
          )}

          {erro && <p role="alert" className="text-red text-sm">{erro}</p>}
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
    </ModalTeclado>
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
        <p className="text-sm font-bold text-text break-words">{produto.nome}</p>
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

function MovModal({ produto: produtoInicial, produtos, tipoInicial = 'entrada', grupo, podeVender, onComprar, onClose, onSalvo }: {
  /** null = escolher na janela (aberta pela aba Hoje). */
  produto: Produto | null;
  produtos: Produto[];
  tipoInicial?: 'entrada' | 'saida';
  /** "Usei" ou "Perdi ou venceu": já é saída e mostra só os motivos do grupo. */
  grupo?: 'uso' | 'perda';
  podeVender: boolean;
  /** Troca a entrada simples pela compra com valor (só com a migration 112). */
  onComprar?: (produto: Produto | null) => void;
  onClose: () => void;
  onSalvo: (produto: Produto, novoEstoque: number, tipo: 'entrada' | 'saida', qtd: number) => void;
}) {
  useScrollLock();

  const [produtoId, setProdutoId] = useState(produtoInicial?.id ?? '');
  const produto = produtoInicial ?? produtos.find(p => p.id === produtoId) ?? null;
  const [motivo,   setMotivo]   = useState<MotivoSaida | null>(null);
  const [todos,    setTodos]    = useState(!grupo);
  const [tipo,     setTipo]     = useState<'entrada' | 'saida'>(tipoInicial);
  const [qtd,      setQtd]      = useState('');
  const [obs,      setObs]      = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');
  const [sucesso,  setSucesso]  = useState<{ tipo: 'entrada' | 'saida'; qtd: number; novoEstoque: number } | null>(null);

  const qtdNum = parseQuantidadeBR(qtd);
  const saldo = produto?.estoque_atual ?? 0;
  const novoEstoque = tipo === 'entrada' ? saldo + qtdNum : saldo - qtdNum;
  const eVenda = tipo === 'saida' && motivo === 'venda';
  // Em venda, só o aviso com o caminho para Vendas (senão ele ficaria abaixo da dobra).
  const gruposVisiveis: GrupoMotivo[] = eVenda ? ['venda'] : todos ? GRUPOS_MOTIVO.map(g => g.key) : [grupo!];

  /** Não fecha enquanto grava: o saldo da lista só atualiza pelo callback depois do sucesso. */
  const fechar = () => { if (!salvando) onClose(); };

  async function salvar() {
    if (!produto) { setErro('Escolha o produto.'); return; }
    if (qtdNum <= 0) { setErro('Informe uma quantidade válida.'); return; }
    const erroMotivo = tipo === 'saida' ? erroMotivoSaida(motivo, obs) : null;
    if (erroMotivo) { setErro(erroMotivo); return; }
    if (tipo === 'saida' && qtdNum > produto.estoque_atual) {
      setErro(`Estoque insuficiente. Disponível: ${formatarQuantidadeBR(produto.estoque_atual)} ${produto.unidade}`);
      return;
    }
    setErro(''); setSalvando(true);

    // A função confere o saldo no banco e devolve o saldo real; o trigger atualiza produtos.estoque_atual
    try {
      const dados = { empresaId: produto.empresa_id, produto, quantidade: qtdNum };
      const r = tipo === 'saida'
        ? await registrarSaida(supabase, { ...dados, motivo, detalhe: obs })
        : await movimentarEstoque(supabase, { ...dados, tipo, motivo: obs });
      // Mostra confirmação de sucesso antes de fechar o modal
      setSucesso({ tipo, qtd: qtdNum, novoEstoque: r.novoSaldo });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível movimentar o estoque.');
    } finally {
      setSalvando(false);
    }
  }

  const concluir = useEffectEvent(onSalvo);
  useEffect(() => {
    if (!sucesso || !produto) return;
    const t = setTimeout(() => concluir(produto, sucesso.novoEstoque, sucesso.tipo, sucesso.qtd), 1300);
    return () => clearTimeout(t);
  }, [sucesso, produto]);

  if (sucesso && produto) {
    const cor = sucesso.tipo === 'entrada' ? 'var(--color-green)' : 'var(--color-red)';
    const bg  = sucesso.tipo === 'entrada' ? 'var(--color-green-soft)' : 'var(--color-red-soft)';
    return (
      <ModalTeclado aria-label="Movimentação registrada" className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40"/>
        <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-3 py-10 px-6">
          <SucessoCheck icone={28} cor={cor} fundo={bg} />
          <p className="text-[17px] font-semibold text-text">
            {sucesso.tipo === 'entrada' ? 'Entrada registrada' : 'Saída registrada'}
          </p>
          <p className="text-sm text-text-2 break-words max-w-full">{produto.nome}</p>
          <p className="text-xs text-text-4">
            {sucesso.tipo === 'entrada' ? '+' : '−'}{formatarQuantidadeBR(sucesso.qtd)} {produto.unidade} · Novo estoque: {formatarQuantidadeBR(sucesso.novoEstoque)} {produto.unidade}
          </p>
        </div>
      </ModalTeclado>
    );
  }

  return (
    <ModalTeclado aria-label="Movimentação de estoque" aoFechar={fechar} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={fechar}/>
      <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-[17px] font-semibold text-text">
              {grupo === 'uso' ? 'O que você usou?' : grupo === 'perda' ? 'O que perdeu ou venceu?' : 'Movimentar estoque'}
            </h2>
            {produto && <p className="text-xs text-text-3 mt-0.5 break-words max-w-[220px]">{produto.nome}</p>}
          </div>
          <button onClick={fechar}
            className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition" aria-label="Fechar">
            <X size={16}/>
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">

          {!produtoInicial && (
            <div>
              <label className={labelClass}>Produto *</label>
              <SearchSelect value={produtoId} onChange={v => { setProdutoId(v); setErro(''); }} placeholder="Qual produto?"
                options={produtos.map(p => ({ value: p.id, label: p.nome, sub: `${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}` }))}/>
            </div>
          )}

          {/* Tipo: entrada / saída ("Usei" e "Perdi" já são saída) */}
          {!grupo && <div className="grid grid-cols-2 gap-2">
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
          </div>}

          {tipo === 'entrada' && onComprar && (
            <button type="button" onClick={() => onComprar(produto)}
              className="text-left text-[13px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
              Foi uma compra? Registre com o valor pago
            </button>
          )}

          {/* Item à vista: categoria, saldo, mínimo e barra até o mínimo */}
          {produto && <ItemDaMovimentacao produto={produto}/>}

          {/* Motivo da saída: obrigatório */}
          {tipo === 'saida' && (
            <div className="flex flex-col gap-3" role="group" aria-label="Motivo da saída">
              {GRUPOS_MOTIVO.filter(g => gruposVisiveis.includes(g.key)).map(g => (
                <div key={g.key}>
                  <p className={labelClass}>{todos ? g.rotulo : 'Motivo *'}</p>
                  <div className="flex flex-wrap gap-2">
                    {MOTIVOS_SAIDA.filter(m => m.grupo === g.key).map(m => {
                      const on = motivo === m.key;
                      return (
                        <button key={m.key} type="button" aria-pressed={on} onClick={() => { setMotivo(m.key); setErro(''); }}
                          className={`min-h-9 px-3 py-1.5 rounded-full border text-[13px] font-medium transition ${on ? 'text-white border-transparent' : 'border-border text-text-2 hover:bg-bg'}`}
                          style={on ? { background: 'var(--color-primary)' } : undefined}>{m.rotulo}</button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {(!todos || eVenda) && (
                <button type="button" onClick={() => { setTodos(true); if (eVenda) setMotivo(null); }} className="self-start text-[13px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
                  Foi outro motivo
                </button>
              )}
            </div>
          )}

          {eVenda ? (
            <div className="rounded-xl p-4 text-[13.5px] text-text-2" style={{ background: 'var(--color-primary-soft)' }}>
              <p>Venda se registra em Vendas ou na comanda da cliente: assim o dinheiro entra no faturamento e o estoque baixa sozinho.</p>
              {podeVender && (
                <Link href="/vendas" className="mt-3 h-10 px-4 rounded-lg text-white text-sm font-bold inline-flex items-center" style={{ background: 'var(--color-primary)' }}>Ir para Vendas</Link>
              )}
            </div>
          ) : <>

          {/* Quantidade */}
          <div>
            <label className={labelClass}>Quantidade *</label>
            <div className="relative">
              <input value={qtd} onChange={e => setQtd(e.target.value)}
                inputMode="decimal" placeholder="0" data-foco-inicial className={inputClass}/>
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm">
                {produto?.unidade}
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
          {produto && qtdNum > 0 && (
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
              {tipo === 'saida' && motivo === 'outro' ? 'Qual foi o motivo? *'
                : <>{tipo === 'saida' ? 'Detalhe' : 'Motivo'} <span className="text-text-4 normal-case font-normal">(opcional)</span></>}
            </label>
            <input value={obs} onChange={e => { setObs(e.target.value); setErro(''); }} maxLength={200}
              placeholder={tipo === 'saida' ? 'Ex: sala 2, cliente alérgica, frasco vazou' : 'Ex: veio de outra unidade'} className={inputClass}/>
          </div>
          </>}

          {erro && <p className="text-red text-sm">{erro}</p>}

          <div className="flex gap-3 mt-1">
            <button onClick={fechar}
              className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
              Cancelar
            </button>
            <button onClick={salvar} disabled={!produto || qtdNum <= 0 || salvando || eVenda || (tipo === 'saida' && !motivo)}
              className={`flex-1 h-10 rounded-xl text-white text-sm font-bold transition disabled:opacity-50 ${
                tipo === 'entrada' ? 'bg-green hover:opacity-90' : 'bg-red hover:opacity-90'
              }`}>
              {salvando ? 'Salvando...' : tipo === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}
            </button>
          </div>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Tela principal ────────────────────────────────────────────

type Aba = 'hoje' | 'produtos' | 'dinheiro' | 'movimentacoes';
type ModalMovState = { produto: Produto | null; tipo: 'entrada' | 'saida'; grupo?: 'uso' | 'perda' };

export default function EstoquePage() {
  const empresaAtiva = useEmpresaAtiva();
  const { pode } = usePermissoes();

  // ── Estado: aba ───────────────────────────────────────────────
  const [aba, setAba] = useState<Aba>('hoje');
  const podeDinheiro = pode('financeiro.ver');
  const podeVender = pode('vendas.acessar');

  // ── Estado: produtos ──────────────────────────────────────────
  const [produtos,  setProdutos]  = useState<Produto[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [busca,        setBusca]        = useState('');
  // Um filtro só (os cartões de resumo viraram filtros no redesign Fichário).
  const [filtro,       setFiltro]       = useState<'todos' | 'alertas' | 'material' | 'venda'>('todos');
  // Celular: linha aberta com Entrada, Saída, Histórico e Editar.
  const [abertoId,     setAbertoId]     = useState<string | null>(null);
  const [modalProd, setModalProd] = useState<ProdutoModalState | null>(null);
  // Entrada/Saída abrem a mesma janela já no tipo escolhido na linha.
  const [modalMov,  setModalMov]  = useState<ModalMovState | null>(null);
  // Compra com valor e despesa (só com a migration 112); a lista traz os produtos já escolhidos.
  const [compras,     setCompras]     = useState(false);
  const [modalCompra, setModalCompra] = useState<Produto[] | null>(null);
  /** Sobe a cada gravação: a aba Dinheiro refaz a consulta. */
  const [versao,      setVersao]      = useState(0);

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

  // ── Busca movimentações (a aba Hoje usa as do mês atual) ───────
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

  // A troca de mês atualiza apenas as movimentações, sem buscar o catálogo inteiro.
  const [tentativa, setTentativa] = useState(0);
  const iniciarMovimentos = useEffectEvent((id: string) => carregarMovimentos(id, mesMov));
  useEffect(() => {
    let ativo = true;
    const id = empresaAtiva.empresaId;
    async function carregarInicial() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!ativo || !user) return;
        setEmpresaId(id);
        void iniciarMovimentos(id);
        const [prods, un, comprasOk] = await Promise.all([
          carregarProdutosEstoque(supabase, id),
          carregarUnidadesVisiveis(supabase, id),
          carregarComprasDisponiveis(supabase, id),
        ]);
        if (!ativo) return;
        setCompras(comprasOk);
        setProdutos(prods);
        setVisiveis(un.unidades);
        setUnidadesDisponivel(un.disponivel);
      } catch (e) {
        if (ativo) setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar o estoque.');
      } finally {
        if (ativo) setLoading(false);
      }
    }
    void carregarInicial();
    return () => { ativo = false; reqMov.current += 1; };
  }, [empresaAtiva.empresaId, tentativa]);

  function abrirAbaMovimentacoes() {
    setAba('movimentacoes');
    if (!movCarregado && empresaId) carregarMovimentos(empresaId, mesMov);
  }

  /** Hoje mostra sempre o mês atual, mesmo depois de navegar por outros meses em Movimentações. */
  function trocarAba(nova: Aba) {
    if (nova === 'movimentacoes') { abrirAbaMovimentacoes(); return; }
    setAba(nova);
    const atual = chaveMesBRT(new Date());
    if (nova === 'hoje' && empresaId && (mesMov !== atual || !movCarregado)) {
      setMesMov(atual);
      carregarMovimentos(empresaId, atual);
    }
  }

  /** Compra gravada: saldo e custo mudaram no banco. Relê sem trocar a tela pelo esqueleto. */
  async function onCompraSalva(mensagem: string) {
    setModalCompra(null); setVersao(v => v + 1); setMovCarregado(false);
    showToast(mensagem);
    if (!empresaId) return;
    if (aba === 'hoje' || aba === 'movimentacoes') carregarMovimentos(empresaId, mesMov);
    try { setProdutos(await carregarProdutosEstoque(supabase, empresaId)); }
    catch { setErroCarga('A compra foi registrada, mas não foi possível atualizar a lista de produtos.'); }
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
    if (filtro === 'alertas') r = r.filter(p => getStatus(p) !== 'ok');
    if (filtro === 'material' || filtro === 'venda') r = r.filter(p => p.tipo === filtro);
    return r;
  }, [produtos, busca, filtro]);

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
    if ((aba === 'hoje' || aba === 'movimentacoes') && empresaId) carregarMovimentos(empresaId, mesMov);
    setVersao(v => v + 1);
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
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 text-white px-5 py-3 rounded-[10px] shadow-lg font-medium text-[13.5px] pointer-events-none"
          style={{ background: 'var(--color-green)' }}>
          <Check size={16} strokeWidth={2.5}/> {toast}
        </div>
      )}

      {/* Header (redesign Fichário, 2026-12): Exportar e Unidades no canto; busca e "Novo produto" na linha 2. */}
      <CabecalhoTela titulo="Estoque"
        apoio={loading || erroCarga ? undefined : `${produtos.length} ${produtos.length === 1 ? 'produto' : 'produtos'}${alertas.length > 0 ? ` · ${alertas.length} abaixo do mínimo` : ''}`}
        acoesTopo={<>
          {aba === 'produtos' && (
            <ExportButton
              disabled={loading || !!erroCarga}
              variant="icone"
              definicao={definicaoEstoqueProdutos()}
              getLinhas={() => filtrados.map(p => ({ nome: p.nome, categoria: rotuloCategoriaProduto(p.categoria), unidade: p.unidade, estoqueAtual: p.estoque_atual, estoqueMinimo: p.estoque_minimo, precoCusto: p.preco_custo, status: rotuloStatusEstoque(getStatus(p)) }))}
            />
          )}
          {aba === 'movimentacoes' && (
            <ExportButton
              disabled={loadingMov || !!erroMov}
              variant="icone"
              definicao={definicaoEstoqueMovimentacoes(mesMov)}
              getLinhas={() => movFiltrados.map(m => ({ criadoEm: m.created_at, produto: m.produto?.nome ?? '—', tipo: m.tipo, quantidade: m.quantidade, unidade: m.produto?.unidade ?? '', motivo: m.motivo }))}
            />
          )}
          {pode('estoque.acessar') && unidadesDisponivel && (
            <button type="button" onClick={() => setModalUnidades(true)} aria-label="Unidades de medida"
              className="h-9 px-3 sm:px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2 hover:bg-bg transition">
              <Ruler size={14} strokeWidth={2}/><span className="hidden sm:inline">Unidades</span>
            </button>
          )}
        </>}>
        {aba === 'produtos' && (
          <div className="flex flex-1 flex-wrap items-center gap-2 bm-mobile-stock-actions">
            <div className="relative flex-1 min-w-[200px] sm:max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-4 pointer-events-none" strokeWidth={2}/>
              <input value={busca} onChange={e => setBusca(e.target.value)}
                placeholder="Buscar produto ou categoria"
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-border bg-surface text-[13.5px] text-text placeholder:text-text-4 focus:outline-none focus:border-accent transition"/>
            </div>
            {!erroCarga && (
              <div className="ml-auto"><BotaoCriar rotulo="Novo produto" onClick={() => setModalProd({ modo: 'criar' })} /></div>
            )}
          </div>
        )}
      </CabecalhoTela>

      {/* Erro ao carregar o estoque */}
      {erroCarga && (
        <div role="alert" className="flex items-center gap-3 rounded-[10px] px-4 py-3 mb-4" style={{ background: 'var(--color-rose-soft)', border: '1px solid var(--color-border)' }}>
          <p className="flex-1 min-w-0 text-[13.5px] font-medium" style={{ color: 'var(--color-rose)' }}>{erroCarga}</p>
          <button onClick={() => { setErroCarga(''); setLoading(true); setTentativa(n => n + 1); }}
            className="text-[13px] font-semibold hover:underline whitespace-nowrap flex-shrink-0" style={{ color: 'var(--color-rose)' }}>
            Tentar de novo
          </button>
        </div>
      )}

      {/* Abas */}
      <SmoothTabs
        variant="underline"
        className="mb-4"
        tabs={[
          { key: 'hoje',          label: 'Hoje' },
          { key: 'produtos',      label: 'Produtos' },
          ...(podeDinheiro ? [{ key: 'dinheiro', label: 'Dinheiro' }] : []),
          { key: 'movimentacoes', label: 'Movimentações' },
        ]}
        active={aba}
        onChange={key => trocarAba(key as Aba)}
      />

      {aba === 'hoje' && !erroCarga && (
        <HojeEstoque
          loading={loading} alertas={alertas} semProdutos={produtos.length === 0}
          movimentos={movimentos} loadingMov={loadingMov} erroMov={erroMov}
          compras={compras} podeVender={podeVender}
          onComprar={setModalCompra}
          onEntrada={() => setModalMov({ produto: null, tipo: 'entrada' })}
          onSaida={grupo => setModalMov({ produto: null, tipo: 'saida', grupo })}
          onVerMovimentos={() => { setFiltroProdId(''); setFiltroTipo('todos'); abrirAbaMovimentacoes(); }}/>
      )}

      {aba === 'dinheiro' && podeDinheiro && empresaId && (
        <DinheiroEstoque empresaId={empresaId} versao={versao} valorParado={loading || erroCarga ? null : resumo.valorTotal}/>
      )}

      {/* ── ABA: PRODUTOS ──────────────────────────────────────── */}
      {aba === 'produtos' && <>
      {/* Filtros (os cartões de resumo viraram estes filtros e a linha do valor em estoque) */}
      {erroCarga ? null : loading ? (
        <div className="flex gap-1.5 mb-4">{[1, 2, 3, 4].map(i => <Sk key={i} className="h-8 w-28 rounded-full"/>)}</div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-4">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap" role="tablist" aria-label="Filtrar produtos">
            {([
              { key: 'todos',    label: 'Todos',                 n: produtos.length },
              { key: 'alertas',  label: 'Precisam de reposição', n: resumo.alertas },
              { key: 'material', label: 'Materiais / Insumos',   n: resumo.materiais },
              { key: 'venda',    label: 'Para venda (PDV)',      n: resumo.venda },
            ] as const).filter(f => f.key !== 'alertas' || f.n > 0 || filtro === 'alertas').map(({ key, label, n }) => {
              const on = filtro === key;
              const alerta = key === 'alertas';
              return (
                <button key={key} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => setFiltro(key)}
                  className={`flex-shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition ${
                    on ? 'text-white border-transparent' : 'bg-surface border-border hover:border-[var(--color-ink4)]'
                  }`}
                  style={on
                    ? { background: alerta ? 'var(--color-rose)' : 'var(--color-primary)' }
                    : { color: alerta ? 'var(--color-rose)' : 'var(--color-ink2)' }}>
                  {label}
                  <span className={`tabular-nums text-[12px] ${on ? 'text-white/75' : 'text-text-4'}`}>{n}</span>
                </button>
              );
            })}
          </div>
          <p className="sm:ml-auto text-[13px] text-text-3 whitespace-nowrap">
            Valor total em estoque: <span className="font-semibold text-text tabular-nums"><Secret>{fmtBRL(resumo.valorTotal)}</Secret></span>
          </p>
        </div>
      )}

      {/* Tabela */}
      {erroCarga ? null : loading ? (
        <div className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Sk className="h-4 w-44"/>
              <Sk className="h-3 w-20 ml-auto"/>
              <Sk className="h-8 w-40 rounded-lg hidden md:block"/>
            </div>
          ))}
        </div>
      ) : filtrados.length === 0 ? (
        <div className={`${PAINEL} text-center py-14`}>
          <p className="text-text-3 text-[13.5px] mb-3">
            {busca || filtro !== 'todos'
              ? 'Nenhum produto encontrado com esses filtros.'
              : 'Nenhum produto cadastrado ainda.'}
          </p>
          {!busca && filtro === 'todos' ? (
            <button onClick={() => setModalProd({ modo: 'criar' })}
              className="text-[13.5px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
              + Cadastrar primeiro produto
            </button>
          ) : (
            <button onClick={() => { setBusca(''); setFiltro('todos'); }}
              className="text-[13.5px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
              Limpar filtros
            </button>
          )}
        </div>
      ) : (<>
        {/* Celular/PWA: uma linha por produto; tocar abre Entrada, Saída, Histórico e Editar */}
        <div className={`lg:hidden ${PAINEL} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
          {filtrados.map(p => {
            const baixo = getStatus(p) !== 'ok';
            const aberto = abertoId === p.id;
            return (
              <div key={p.id}>
                <button type="button" onClick={() => setAbertoId(aberto ? null : p.id)} aria-expanded={aberto}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-semibold text-text break-words">{p.nome}</span>
                    <span className="block text-[12px] text-text-3 break-words">
                      {rotuloCategoriaProduto(p.categoria)}{p.tipo === 'venda' ? ' · PDV' : ''} · mínimo {p.estoque_minimo > 0 ? formatarQuantidadeBR(p.estoque_minimo) : '—'}
                    </span>
                  </span>
                  <span className="text-[13.5px] font-semibold tabular-nums whitespace-nowrap" style={{ color: baixo ? 'var(--color-rose)' : 'var(--color-ink)' }}>
                    {formatarQuantidadeBR(Number(p.estoque_atual))} <span className="text-[12px] font-normal text-text-4">{p.unidade}</span>
                  </span>
                  <ChevronDown size={15} className="text-text-4 flex-shrink-0 transition-transform" style={{ transform: aberto ? 'rotate(180deg)' : undefined }}/>
                </button>
                {aberto && (
                  <div className="grid grid-cols-2 gap-2 px-4 pb-3">
                    <button type="button" onClick={() => setModalMov({ produto: p, tipo: 'entrada' })} aria-label={`Registrar entrada de ${p.nome}`}
                      className="press h-10 rounded-lg border border-border bg-surface inline-flex items-center justify-center gap-1.5 text-[13px] font-medium" style={{ color: 'var(--color-green)' }}>
                      <ArrowUp size={14} strokeWidth={2.4}/> Entrada
                    </button>
                    <button type="button" onClick={() => setModalMov({ produto: p, tipo: 'saida' })} aria-label={`Registrar saída de ${p.nome}`}
                      className="press h-10 rounded-lg border border-border bg-surface inline-flex items-center justify-center gap-1.5 text-[13px] font-medium" style={{ color: 'var(--color-rose)' }}>
                      <ArrowDown size={14} strokeWidth={2.4}/> Saída
                    </button>
                    <button type="button" onClick={() => abrirHistoricoProduto(p)} aria-label={`Histórico de ${p.nome}`}
                      className="h-10 rounded-lg border border-border bg-surface inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-text-2">
                      <CalendarDays size={14} strokeWidth={2}/> Histórico
                    </button>
                    <button type="button" onClick={() => setModalProd({ modo: 'editar', produto: p })} aria-label={`Editar ${p.nome}`}
                      className="h-10 rounded-lg border border-border bg-surface inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-text-2">
                      <Edit3 size={14} strokeWidth={2}/> Editar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className={`hidden lg:block ${PAINEL} overflow-y-hidden overflow-x-auto max-md:shadow-[inset_-12px_0_12px_-12px_rgba(0,0,0,0.15)]`}>
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Produto</th>
                <th className="hidden xl:table-cell px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Tipo</th>
                <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Em estoque</th>
                <th className="hidden xl:table-cell px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Mínimo</th>
                <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Custo unit.</th>
                <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Movimentar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border-soft)]">
              {filtrados.map(p => {
                const status = getStatus(p);
                const baixo = status !== 'ok';
                return (
                  <tr key={p.id} onClick={() => setModalProd({ modo: 'editar', produto: p })} title="Editar produto"
                    className="cursor-pointer hover:bg-[var(--color-bg)] transition-colors">
                    <td className="px-4 py-3">
                      <div className="max-w-[240px] xl:max-w-[320px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <button type="button" className="text-left text-[13.5px] font-semibold text-text break-words" aria-label={`Editar produto ${p.nome}`}>{p.nome}</button>
                        {baixo && (
                          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] whitespace-nowrap"
                            style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
                            {STATUS_CFG[status].label}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-text-3 break-words">{rotuloCategoriaProduto(p.categoria)}<span className="xl:hidden">{p.tipo === 'venda' ? ' · Revenda' : ''}{p.estoque_minimo > 0 ? ` · mín. ${formatarQuantidadeBR(p.estoque_minimo)} ${p.unidade}` : ''}</span></p>
                      </div>
                    </td>
                    <td className="hidden xl:table-cell px-4 py-3 text-[13px] text-text-2 whitespace-nowrap">
                      {p.tipo === 'venda' ? 'Revenda' : 'Uso em atendimento'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="text-[13.5px] font-semibold tabular-nums" style={{ color: baixo ? 'var(--color-rose)' : 'var(--color-ink)' }}>
                        {formatarQuantidadeBR(Number(p.estoque_atual))}
                      </span>
                      <span className="text-[12px] text-text-4 ml-1">{p.unidade}</span>
                      {unidadePedeQtdPorUnidade(p.unidade) && p.qtd_por_unidade > 1 && (
                        <span className="block text-[11.5px] text-text-4">
                          {Math.round(Number(p.estoque_atual) * p.qtd_por_unidade)} un
                        </span>
                      )}
                    </td>
                    <td className="hidden xl:table-cell px-4 py-3 text-right text-[13px] text-text-2 tabular-nums whitespace-nowrap">
                      {p.estoque_minimo > 0 ? `${formatarQuantidadeBR(p.estoque_minimo)} ${p.unidade}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-[13px] text-text-2 tabular-nums whitespace-nowrap">
                      {p.preco_custo > 0 ? fmtBRL(p.preco_custo) : '—'}
                    </td>
                    <td className="px-4 py-2.5" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button onClick={() => setModalMov({ produto: p, tipo: 'entrada' })} title="Registrar entrada de estoque"
                          aria-label={`Registrar entrada de ${p.nome}`}
                          className="h-8 px-2.5 rounded-lg border border-border bg-surface inline-flex items-center gap-1 text-[12.5px] font-medium hover:bg-bg transition"
                          style={{ color: 'var(--color-green)' }}>
                          <ArrowUp size={13} strokeWidth={2.4}/> Entrada
                        </button>
                        <button onClick={() => setModalMov({ produto: p, tipo: 'saida' })} title="Registrar saída de estoque"
                          aria-label={`Registrar saída de ${p.nome}`}
                          className="h-8 px-2.5 rounded-lg border border-border bg-surface inline-flex items-center gap-1 text-[12.5px] font-medium hover:bg-bg transition"
                          style={{ color: 'var(--color-rose)' }}>
                          <ArrowDown size={13} strokeWidth={2.4}/> Saída
                        </button>
                        <button onClick={() => abrirHistoricoProduto(p)} title="Ver histórico de movimentações deste produto"
                          aria-label={`Histórico de ${p.nome}`}
                          className="w-8 h-8 rounded-lg border border-border bg-surface flex items-center justify-center text-text-3 hover:bg-bg hover:text-text-2 transition">
                          <CalendarDays size={13} strokeWidth={2}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>)}
      </>}

      {/* ── ABA: MOVIMENTAÇÕES ─────────────────────────────────── */}
      {aba === 'movimentacoes' && (
        <div>
          {/* Mês, tipo e produto numa linha */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-4">
            <SeletorMes rotulo={rotuloMesAno(mesMov)}
              onAnterior={() => navMes(-1)}
              onSeguinte={mesMov >= chaveMesBRT(new Date()) ? null : () => navMes(1)}/>
            <div className="flex gap-1.5" role="tablist" aria-label="Filtrar por tipo">
              {([
                { key: 'todos',   label: 'Todas'    },
                { key: 'entrada', label: 'Entradas' },
                { key: 'saida',   label: 'Saídas'   },
              ] as const).map(({ key, label }) => {
                const on = filtroTipo === key;
                return (
                  <button key={key} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => setFiltroTipo(key)}
                    className={`h-8 px-3 rounded-full text-[13px] font-medium border transition ${
                      on ? 'text-white border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'
                    }`}
                    style={on ? { background: 'var(--color-primary)' } : undefined}>
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="w-full lg:w-72 lg:ml-auto min-w-0">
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

          {erroMov && (
            <div role="alert" className="flex items-center gap-3 rounded-[10px] px-4 py-3 mb-4" style={{ background: 'var(--color-rose-soft)', border: '1px solid var(--color-border)' }}>
              <p className="flex-1 min-w-0 text-[13.5px] font-medium" style={{ color: 'var(--color-rose)' }}>{erroMov}</p>
              <button onClick={() => empresaId && carregarMovimentos(empresaId, mesMov)}
                className="text-[13px] font-semibold hover:underline whitespace-nowrap flex-shrink-0" style={{ color: 'var(--color-rose)' }}>
                Tentar de novo
              </button>
            </div>
          )}

          {/* Resumo do mês numa linha (com erro, nada: não afirmar "mês vazio") */}
          {erroMov ? null : loadingMov ? (
            <Sk className="h-4 w-72 mb-3"/>
          ) : (
            <p className="text-[13px] text-text-3 mb-3">
              {filtroProdId && produtoFiltradoNome && (
                <span className="inline-flex items-center gap-1 mr-2 text-[12.5px] font-medium px-2 py-0.5 rounded-[5px]"
                  style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                  {produtoFiltradoNome}
                  <button onClick={() => setFiltroProdId('')} className="hover:opacity-70 transition" aria-label="Limpar filtro de produto">
                    <X size={12} strokeWidth={2.5}/>
                  </button>
                </span>
              )}
              <span className="tabular-nums"><Secret>{`${resumoMov.entradas}`}</Secret></span> {resumoMov.entradas === 1 ? 'entrada' : 'entradas'} ({formatarQuantidadeBR(resumoMov.qtdEntradas)} unid.)
              {' · '}
              <span className="tabular-nums"><Secret>{`${resumoMov.saidas}`}</Secret></span> {resumoMov.saidas === 1 ? 'saída' : 'saídas'} ({formatarQuantidadeBR(resumoMov.qtdSaidas)} unid.)
            </p>
          )}

          {/* Lista de movimentações */}
          {erroMov ? null : loadingMov ? (
            <div className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="flex items-center gap-4 px-4 py-3.5">
                  <Sk className="h-4 w-20"/><Sk className="h-4 w-40"/><Sk className="h-4 w-14 ml-auto"/>
                </div>
              ))}
            </div>
          ) : movFiltrados.length === 0 ? (
            <div className={`${PAINEL} text-center py-14`}>
              <p className="text-text-3 text-[13.5px]">
                {movimentos.length === 0
                  ? 'Nenhuma movimentação registrada neste mês.'
                  : 'Nenhuma movimentação encontrada com esses filtros.'}
              </p>
              {movimentos.length > 0 && (
                <button onClick={() => { setFiltroTipo('todos'); setFiltroProdId(''); }}
                  className="text-[13.5px] font-semibold hover:underline mt-2" style={{ color: 'var(--color-primary)' }}>
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (<>
            {/* Celular/PWA: lista (nada cortado) */}
            <div className={`lg:hidden ${PAINEL} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
              {movFiltrados.map(m => {
                const isEntrada = m.tipo === 'entrada';
                const isAjuste  = m.tipo === 'ajuste';
                const cor = isEntrada ? 'var(--color-green)' : isAjuste ? 'var(--color-primary)' : 'var(--color-rose)';
                return (
                  <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[13.5px] font-semibold text-text break-words">{m.produto?.nome ?? '—'}</p>
                      <p className="text-[12px] text-text-3 break-words">
                        {rotuloDataHoraBRT(m.created_at)} · {m.agendamento_id ? 'Via comanda' : (m.motivo || 'Registro manual')}
                      </p>
                    </div>
                    <p className="text-[13.5px] font-semibold flex-shrink-0 whitespace-nowrap tabular-nums" style={{ color: cor }}>
                      {isEntrada ? '+' : isAjuste ? '=' : '−'}{formatarQuantidadeBR(Number(m.quantidade))}
                      <span className="text-[12px] font-normal text-text-4 ml-1">{m.produto?.unidade ?? ''}</span>
                    </p>
                  </div>
                );
              })}
            </div>
            <div className={`hidden lg:block ${PAINEL} overflow-y-hidden overflow-x-auto`}>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Data</th>
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Produto</th>
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Tipo</th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Quantidade</th>
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Motivo / origem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-soft)]">
                  {movFiltrados.map(m => {
                    const isEntrada = m.tipo === 'entrada';
                    const isAjuste  = m.tipo === 'ajuste';
                    const cor = isEntrada ? 'var(--color-green)' : isAjuste ? 'var(--color-primary)' : 'var(--color-rose)';
                    return (
                      <tr key={m.id}>
                        <td className="px-4 py-3 text-[13px] text-text-2 whitespace-nowrap">{rotuloDataHoraBRT(m.created_at)}</td>
                        <td className="px-4 py-3"><p className="text-[13.5px] font-medium text-text break-words max-w-[200px] xl:max-w-[280px]">{m.produto?.nome ?? '—'}</p></td>
                        <td className="px-4 py-3 text-[13px] whitespace-nowrap" style={{ color: cor }}>
                          {isEntrada ? 'Entrada' : isAjuste ? 'Ajuste' : 'Saída'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="text-[13.5px] font-semibold tabular-nums" style={{ color: cor }}>
                            {isEntrada ? '+' : isAjuste ? '=' : '−'}{formatarQuantidadeBR(Number(m.quantidade))}
                          </span>
                          <span className="text-[12px] text-text-4 ml-1">{m.produto?.unidade ?? ''}</span>
                        </td>
                        <td className="px-4 py-3 text-[13px] text-text-3">
                          <p className="break-words max-w-[180px] xl:max-w-[260px]">{m.agendamento_id ? 'Via comanda' : (m.motivo || 'Registro manual')}</p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>)}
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
          produtos={produtos}
          tipoInicial={modalMov.tipo}
          grupo={modalMov.grupo}
          podeVender={podeVender}
          onComprar={compras ? p => { setModalMov(null); setModalCompra(p ? [p] : []); } : undefined}
          onClose={() => setModalMov(null)}
          onSalvo={onMovSalvo}/>
      )}
      {modalCompra && empresaId && (
        <CompraModal
          empresaId={empresaId}
          produtos={produtos}
          visiveis={visiveis}
          iniciais={modalCompra}
          podeLancarDespesa={pode('despesas.gerenciar')}
          onClose={() => setModalCompra(null)}
          onSalvo={onCompraSalva}/>
      )}
    </div>
  );
}
