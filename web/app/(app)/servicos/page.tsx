'use client';

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useRef } from 'react';
import { Plus, Clock, Edit3, X, Trash2, Package2, Layers, Zap, EyeOff, ChevronDown, Tags } from 'lucide-react';
import { BarraBusca } from '@/components/BarraBusca';
import { casaBusca, compararNome } from '@shared/busca';
import {
  IconCilios, IconSobrancelhas, IconDepilacao, IconUnhas,
  IconPele, IconDermaplaning, IconMaquiagem, IconOutros,
  CategoriaIcon, CategoriaIconCustom,
} from '@/components/CategoriaIcon';
import { createClient } from '@/lib/supabase/client';
import { mensagemErroBanco } from '@shared/erros';
import { buscarTodasPaginas } from '@shared/paginacao';
import { useScrollLock } from '@/lib/useScrollLock';
import { Sk } from '@/components/Skeleton';
import { SearchSelect } from '@/components/SearchSelect';
import { ExportButton } from '@/components/ExportButton';
import { definicaoServicos } from '@shared/exportacao/servicos';
import { CategoriaPicker } from '@/components/CategoriaPicker';
import { CategoriasManagerModal } from '@/components/CategoriasManagerModal';
import { usePermissoes } from '@/components/PermissoesProvider';
import {
  resolverCategoriaServico, bgDaCor,
  type CategoriaCustom, type CategoriaResolvida,
} from '@shared/categorias';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { formatarDuracao } from '@shared/dominio';
import { validarServico, DURACOES_PADRAO, lerPrecoServico } from '@shared/servicos';
import { parseValorBR } from '@shared/comanda-fechamento';
import {
  excluirServicoConferido, sincronizarInsumos, mapearInsumosCarregados,
  SELECT_INSUMOS_SERVICO, MSG_SERVICO_USADO, type InsumoItem,
} from '@shared/servicos-consultas';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

type CategoriaKey =
  | 'cilios' | 'sobrancelhas' | 'depilacao' | 'unhas'
  | 'pele' | 'dermaplaning' | 'maquiagem' | 'outros';

type Servico = {
  id: string; empresa_id: string; nome: string; descricao?: string;
  categoria: string | null; categoria_id?: string | null; preco: number; custo: number;
  duracao_minutos: number; ativo: boolean;
};

// ── Configuração de categoria ─────────────────────────────────

const CATEGORIAS: { key: CategoriaKey; label: string; icon: React.ElementType; cor: string; bg: string }[] = [
  { key: 'cilios',        label: 'Cílios',        icon: IconCilios,       cor: '#4F46E5', bg: '#EEF2FF' },
  { key: 'sobrancelhas',  label: 'Sobrancelhas',  icon: IconSobrancelhas, cor: '#7C3AED', bg: '#F3EFFE' },
  { key: 'depilacao',     label: 'Depilação',     icon: IconDepilacao,    cor: '#D4608A', bg: '#FDF0F5' },
  { key: 'unhas',         label: 'Unhas',         icon: IconUnhas,        cor: '#B45309', bg: '#FEF3E2' },
  { key: 'pele',          label: 'Pele',          icon: IconPele,         cor: '#0D7E5F', bg: '#EAFAF5' },
  { key: 'dermaplaning',  label: 'Dermaplaning',  icon: IconDermaplaning, cor: '#0891B2', bg: '#ECFEFF' },
  { key: 'maquiagem',     label: 'Maquiagem',     icon: IconMaquiagem,    cor: '#C026D3', bg: '#FDF4FF' },
  { key: 'outros',        label: 'Outros',        icon: IconOutros,       cor: '#6B7280', bg: '#F3F4F6' },
];


/** Atalhos de duração vindos da regra única (shared/servicos.ts). */
const DURACOES = DURACOES_PADRAO.map(valor => ({ label: formatarDuracao(valor), valor }));


// ── Inputs ────────────────────────────────────────────────────

const inputClass = "w-full h-10 px-3.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass = "block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5";

// ── Modal criar / editar ──────────────────────────────────────

type ModalState =
  | { modo: 'criar'; categoria?: CategoriaKey; categoriaId?: string }
  | { modo: 'editar'; servico: Servico };

function ServicoModal({ empresaId, state, customs, onClose, onSalvo, onCustomCriada }: {
  empresaId: string;
  state: ModalState;
  customs: CategoriaCustom[];
  onClose: () => void;
  onSalvo: (s: Servico) => void;
  onCustomCriada: (c: CategoriaCustom) => void;
}) {
  useScrollLock();
  const editando = state.modo === 'editar' ? state.servico : null;
  const categoriaIdInicial: string | null = editando
    ? (editando.categoria_id ?? null)
    : (state.modo === 'criar' ? (state.categoriaId ?? null) : null);
  const categoriaInicial: string | null = categoriaIdInicial
    ? null
    : (editando?.categoria ?? (state.modo === 'criar' ? (state.categoria ?? 'outros') : 'outros'));

  const [nome,        setNome]        = useState(editando?.nome      ?? '');
  const [descricao,   setDescricao]   = useState(editando?.descricao ?? '');
  const [categoria,   setCategoria]   = useState<string | null>(categoriaInicial);
  const [categoriaId, setCategoriaId] = useState<string | null>(categoriaIdInicial);
  const [preco,       setPreco]       = useState(editando ? String(editando.preco) : '');
  const [custo,       setCusto]       = useState(editando && editando.custo > 0 ? String(editando.custo) : '');
  const duracaoInicial = editando?.duracao_minutos ?? 60;
  const duracaoEhPreset = DURACOES.some(d => d.valor === duracaoInicial);
  const [duracao,           setDuracao]           = useState(duracaoInicial);
  const [duracaoPersonal,   setDuracaoPersonal]   = useState(!duracaoEhPreset);
  const [horasInput,        setHorasInput]        = useState(String(Math.floor(duracaoInicial / 60)));
  const [minutosInput,      setMinutosInput]      = useState(String(duracaoInicial % 60));
  const [salvando,  setSalvando]  = useState(false);
  const [criadoId,  setCriadoId]  = useState<string | null>(null);
  const [erro,      setErro]      = useState('');
  const [sucesso,   setSucesso]   = useState<Servico | null>(null);

  // ── Insumos ────────────────────────────────────────────────
  const [produtos,    setProdutos]    = useState<{ id: string; nome: string; unidade: string }[]>([]);
  const [insumos,     setInsumos]     = useState<InsumoItem[]>([]);
  const [addProdId,   setAddProdId]   = useState('');
  // Receita gravada (ids de produto): a gravação é por diferença contra ela.
  const [insumosOriginais, setInsumosOriginais] = useState<string[]>([]);
  // Em edição, só deixa salvar depois de carregar os insumos (senão a sincronização apagaria a receita).
  const [insumosCarregados, setInsumosCarregados] = useState(!editando);

  useEffect(() => {
    (async () => {
      // Busca produtos da empresa para o select
      // Paginado (o PostgREST corta em 1000 linhas); erro de qualquer página avisa e não deixa lista parcial calada.
      let errProds: { message?: string } | null = null;
      const prods = await buscarTodasPaginas<{ id: string; nome: string; unidade: string }>(async (de, ate) => {
        const r = await supabase.from('produtos').select('id, nome, unidade')
          .eq('empresa_id', empresaId).eq('ativo', true).order('nome').order('id').range(de, ate);
        if (r.error) errProds = r.error;
        return r;
      });
      if (errProds) setErro(mensagemErroBanco(errProds, 'carregar os produtos'));
      setProdutos(prods);

      // Busca insumos já vinculados (só no modo editar)
      if (editando) {
        const { data: ins, error: errInsCarga } = await supabase.from('servico_produtos')
          .select(SELECT_INSUMOS_SERVICO)
          .eq('servico_id', editando.id);
        if (errInsCarga) {
          setErro(mensagemErroBanco(errInsCarga, 'carregar os insumos do serviço') + ' Feche e abra o serviço de novo para editar.');
          return;
        }
        const carregados = mapearInsumosCarregados((ins ?? []) as unknown[]);
        setInsumos(carregados);
        setInsumosOriginais(carregados.map(i => i.produto_id));
        setInsumosCarregados(true);
      }
    })();
  }, [empresaId, editando?.id]);

  function adicionarInsumo(prodId: string) {
    if (!prodId || insumos.find(i => i.produto_id === prodId)) return;
    const prod = produtos.find(p => p.id === prodId);
    if (!prod) return;
    setInsumos(prev => [...prev, { produto_id: prodId, nome: prod.nome, unidade: prod.unidade, quantidade: '1' }]);
    setAddProdId('');
  }

  function removerInsumo(prodId: string) {
    setInsumos(prev => prev.filter(i => i.produto_id !== prodId));
  }

  function atualizarQtd(prodId: string, qtd: string) {
    setInsumos(prev => prev.map(i => i.produto_id === prodId ? { ...i, quantidade: qtd } : i));
  }

  // Insumos gravados por diferença (shared/servicos-consultas.ts, igual ao app): uma falha nunca
  // apaga a receita inteira. Em edição, salvar espera os insumos carregarem.
  const podeSalvar = nome.trim().length > 0 && preco.trim().length > 0 && insumosCarregados;

  async function salvar() {
    if (!podeSalvar || salvando) return;
    const precoNum = lerPrecoServico(preco);
    const msgInvalido = validarServico({ nome, preco: precoNum, duracao });
    if (msgInvalido) { setErro(msgInvalido); return; }
    setErro(''); setSalvando(true);

    const payload = {
      empresa_id:      empresaId,
      nome:            nome.trim(),
      descricao:       descricao.trim() || null,
      categoria:       categoriaId ? null : categoria,
      categoria_id:    categoriaId,
      preco:           precoNum,
      custo:           parseValorBR(custo),
      duracao_minutos: duracao,
      ativo:           editando?.ativo ?? true,
    };

    // Depois de criar, uma nova tentativa (falha nos insumos) edita o mesmo serviço, nunca duplica.
    const idSalvar = editando?.id ?? criadoId;
    let salvo: Servico;
    if (idSalvar) {
      const { data, error } = await supabase
        .from('servicos').update(payload).eq('id', idSalvar).eq('empresa_id', empresaId).select();
      if (error || !data || data.length === 0) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar o serviço'));
        return;
      }
      salvo = data[0] as Servico;
    } else {
      const { data, error } = await supabase
        .from('servicos').insert(payload).select().single();
      if (error || !data) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'criar o serviço'));
        return;
      }
      salvo = data as Servico;
      setCriadoId(salvo.id);
    }
    const errIns = await sincronizarInsumos(supabase, salvo.id, insumosOriginais, insumos);
    setSalvando(false);
    if (errIns) { setErro(`${editando ? 'Serviço salvo' : 'Serviço criado'}, mas os insumos não: ${errIns}`); return; }
    setSucesso(salvo);
  }

  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => onSalvo(sucesso), 1300);
    return () => clearTimeout(t);
  }, [sucesso]);

  const catAtual = resolverCategoriaServico(categoria, categoriaId, customs);

  if (sucesso) {
    const catSucesso = resolverCategoriaServico(sucesso.categoria, sucesso.categoria_id, customs);
    return (
      <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm"/>
        <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-2.5 py-10 px-6">
          <div className="relative flex items-center justify-center" style={{ width: 64, height: 64 }}>
            <div className="bm-glow absolute inset-0 rounded-full blur-lg" style={{ background: 'var(--color-green-soft)' }}/>
            <div className="relative flex items-center justify-center rounded-full"
              style={{ width: 64, height: 64, background: 'var(--color-green-soft)', animation: 'bm-pop .5s cubic-bezier(.2,.9,.3,1) both' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" style={{ strokeDasharray: 30, strokeDashoffset: 30, animation: 'bm-draw .55s .3s ease forwards' }}/>
              </svg>
            </div>
          </div>
          <p className="font-serif text-lg text-text">{editando ? 'Serviço atualizado!' : 'Serviço criado!'}</p>
          <p className="text-sm text-text-2 truncate max-w-full">{sucesso.nome}</p>
          <p className="text-xs text-text-4">{catSucesso.label} · {fmtBRL(sucesso.preco)}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-lg max-h-[90dvh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <h2 className="font-serif text-xl text-text">
            {editando ? 'Editar serviço' : 'Novo serviço'}
          </h2>
          <button onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 flex flex-col gap-4">

          {/* Nome */}
          <div>
            <label className={labelClass}>Nome do serviço *</label>
            <input value={nome} onChange={e => setNome(e.target.value)}
              placeholder="Ex: Design de Sobrancelha" className={inputClass}/>
          </div>

          {/* Descrição */}
          <div>
            <label className={labelClass}>Descrição <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
            <textarea value={descricao} onChange={e => setDescricao(e.target.value)}
              rows={2} placeholder="Detalhes do serviço..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
          </div>

          {/* Categoria */}
          <div>
            <label className={labelClass}>Categoria</label>
            <CategoriaPicker
              empresaId={empresaId}
              customs={customs}
              categoria={categoria}
              categoriaId={categoriaId}
              onSelect={(c, id) => { setCategoria(c); setCategoriaId(id); }}
              onCustomCriada={onCustomCriada}
            />
          </div>

          {/* Preço e Custo */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Preço cobrado *</label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                <input value={preco} onChange={e => setPreco(e.target.value)}
                  inputMode="decimal" placeholder="0,00"
                  className={`${inputClass} pl-9`}/>
              </div>
            </div>
            <div>
              <label className={labelClass}>Custo <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                <input value={custo} onChange={e => setCusto(e.target.value)}
                  inputMode="decimal" placeholder="0,00"
                  className={`${inputClass} pl-9`}/>
              </div>
            </div>
          </div>

          {/* Duração */}
          <div>
            <label className={labelClass}>Duração</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {DURACOES.map(({ label, valor }) => {
                const ativo = !duracaoPersonal && duracao === valor;
                return (
                  <button key={valor} type="button"
                    onClick={() => {
                      setDuracao(valor);
                      setDuracaoPersonal(false);
                      setHorasInput(String(Math.floor(valor / 60)));
                      setMinutosInput(String(valor % 60));
                    }}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                      ativo
                        ? 'bg-primary-soft border-primary/30 text-primary'
                        : 'bg-bg border-border text-text-3 hover:border-accent'
                    }`}>
                    <Clock size={11} strokeWidth={2}/>
                    {label}
                  </button>
                );
              })}
              <button type="button"
                onClick={() => setDuracaoPersonal(true)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                  duracaoPersonal
                    ? 'bg-primary-soft border-primary/30 text-primary'
                    : 'bg-bg border-border text-text-3 hover:border-accent'
                }`}>
                <Clock size={11} strokeWidth={2}/>
                Personalizada
              </button>
            </div>
            {duracaoPersonal && (
              <div className="rounded-xl p-3 flex items-center gap-3 flex-wrap" style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border-soft)' }}>
                <div className="flex items-center gap-2">
                  <input
                    value={horasInput}
                    onChange={e => {
                      const txt = e.target.value.replace(/\D/g, '').slice(0, 2);
                      setHorasInput(txt);
                      const h = parseInt(txt, 10) || 0;
                      const m = parseInt(minutosInput, 10) || 0;
                      const total = h * 60 + Math.min(m, 59);
                      if (total > 0) setDuracao(total);
                    }}
                    onBlur={() => { if (horasInput === '') setHorasInput('0'); }}
                    inputMode="numeric"
                    placeholder="0"
                    aria-label="Horas"
                    className={`${inputClass} w-16 text-center`}
                  />
                  <span className="text-xs font-semibold text-text-3">h</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={minutosInput}
                    onChange={e => {
                      const txt = e.target.value.replace(/\D/g, '').slice(0, 2);
                      setMinutosInput(txt);
                      const m = Math.min(parseInt(txt, 10) || 0, 59);
                      const h = parseInt(horasInput, 10) || 0;
                      const total = h * 60 + m;
                      if (total > 0) setDuracao(total);
                    }}
                    onBlur={() => {
                      const m = parseInt(minutosInput, 10);
                      if (isNaN(m)) { setMinutosInput('0'); return; }
                      const clamped = Math.min(Math.max(m, 0), 59);
                      setMinutosInput(String(clamped));
                    }}
                    inputMode="numeric"
                    placeholder="0"
                    aria-label="Minutos"
                    className={`${inputClass} w-16 text-center`}
                  />
                  <span className="text-xs font-semibold text-text-3">min</span>
                </div>
                <span className="text-xs text-text-4 ml-auto">= {formatarDuracao(duracao)}</span>
              </div>
            )}
          </div>

          {/* Preview */}
          <div className="rounded-xl p-3.5 flex items-center gap-3 border"
            style={{ backgroundColor: catAtual.bg, borderColor: `${catAtual.cor}30` }}>
            {catAtual.iconeCustom
              ? <CategoriaIconCustom name={catAtual.iconeCustom} size={28} strokeWidth={1.5} style={{ color: catAtual.cor, flexShrink: 0 }}/>
              : <CategoriaIcon categoria={catAtual.iconeBuiltin ?? 'outros'} size={28} strokeWidth={1.5} style={{ color: catAtual.cor, flexShrink: 0 }}/>}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-text truncate">{nome || 'Nome do serviço'}</p>
              <p className="text-xs text-text-3 mt-0.5">
                {formatarDuracao(duracao)} · {preco ? fmtBRL(lerPrecoServico(preco) || 0) : 'Preço não definido'}
              </p>
            </div>
          </div>

          {/* Insumos */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Package2 size={14} className="text-text-3" strokeWidth={2}/>
              <label className={labelClass} style={{ marginBottom: 0 }}>Insumos consumidos</label>
              <span className="text-xs text-text-4 font-normal normal-case">(opcional)</span>
            </div>
            <p className="text-xs text-text-4 mb-3">
              Produtos debitados do estoque ao concluir um agendamento deste serviço.
            </p>

            {/* Lista de insumos */}
            {insumos.length > 0 && (
              <div className="flex flex-col gap-2 mb-3">
                {insumos.map(ins => (
                  <div key={ins.produto_id} className="flex items-center gap-2 bg-bg rounded-xl px-3 py-2">
                    <span className="flex-1 text-sm text-text truncate">{ins.nome}</span>
                    <input
                      value={ins.quantidade}
                      onChange={e => atualizarQtd(ins.produto_id, e.target.value)}
                      inputMode="decimal"
                      className="w-16 h-8 px-2 text-sm text-center rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition"
                    />
                    <span className="text-xs text-text-4 w-6 flex-shrink-0">{ins.unidade}</span>
                    <button type="button" onClick={() => removerInsumo(ins.produto_id)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:text-red hover:bg-red/10 transition flex-shrink-0">
                      <Trash2 size={12} strokeWidth={2}/>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Adicionar produto */}
            <SearchSelect
              options={produtos
                .filter(p => !insumos.find(i => i.produto_id === p.id))
                .map(p => ({ value: p.id, label: p.nome, sub: p.unidade }))}
              value={addProdId}
              onChange={id => { setAddProdId(id); adicionarInsumo(id); }}
              placeholder="+ Adicionar insumo..."
            />
          </div>

          {erro && <p className="text-red text-sm">{erro}</p>}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-5 border-t border-border flex-shrink-0">
          <button onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
            Cancelar
          </button>
          <button onClick={salvar} disabled={!podeSalvar || salvando}
            className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-50">
            {salvando ? 'Salvando...' : editando ? 'Salvar alterações' : 'Criar serviço'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Card de serviço ───────────────────────────────────────────

function ServicoCard({ servico, resolvida, podeGerenciar, onToggle, onEdit, onDelete, onCancelDelete, excluindo }: {
  servico: Servico;
  resolvida: CategoriaResolvida;
  podeGerenciar: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onCancelDelete: () => void;
  excluindo: boolean;
}) {
  let hue = 0;
  for (let i = 0; i < resolvida.chave.length; i++) hue = (hue * 31 + resolvida.chave.charCodeAt(i)) % 360;

  return (
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 20, padding: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.04)', opacity: servico.ativo ? 1 : 0.5, transition: 'opacity 0.2s' }}>
      {/* Uma única linha a partir de sm — em telas largas nao sobra vao vazio; empilha só no mobile */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">

        {/* Ícone + nome/descrição */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div style={{ width: 36, height: 36, borderRadius: 12, background: `linear-gradient(140deg, oklch(0.55 0.16 ${hue}), oklch(0.42 0.17 ${hue}))`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {resolvida.iconeCustom
              ? <CategoriaIconCustom name={resolvida.iconeCustom} size={15} strokeWidth={2} color="white"/>
              : <CategoriaIcon categoria={resolvida.iconeBuiltin ?? 'outros'} size={15} strokeWidth={2} color="white"/>}
          </div>
          <div className="flex-1 min-w-0">
            <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-ink)', fontFamily: 'var(--font-sans)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{servico.nome}</p>
            {servico.descricao && (
              <p style={{ fontSize: 11.5, color: 'var(--color-ink3)', marginTop: 2, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' } as React.CSSProperties}>{servico.descricao}</p>
            )}
          </div>
        </div>

        {/* Preço/duração + ações — hugam a direita, sem espaco morto no meio */}
        <div className="flex items-center justify-between sm:justify-end gap-4 pt-3 sm:pt-0 sm:pl-4 border-t sm:border-t-0 sm:border-l border-[var(--color-border-soft)]">
          <div className="flex flex-col items-start sm:items-end gap-0.5 flex-shrink-0 sm:min-w-[92px]">
            <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-primary)', fontFamily: 'var(--font-sans)', whiteSpace: 'nowrap' }}>
              {fmtBRL(servico.preco)}
            </span>
            <span className="flex items-center gap-1" style={{ fontSize: 11, color: 'var(--color-ink4)', whiteSpace: 'nowrap' }}>
              <Clock size={10} strokeWidth={2}/> {formatarDuracao(servico.duracao_minutos)}
              {servico.custo > 0 && <> · Custo {fmtBRL(servico.custo)}</>}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {!podeGerenciar ? null : excluindo ? (
              <>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-rose)', fontFamily: 'var(--font-sans)', whiteSpace: 'nowrap' }}>Excluir?</span>
                <button onClick={onDelete} aria-label="Confirmar exclusão"
                  className="w-8 h-8 rounded-lg flex items-center justify-center transition"
                  style={{ background: 'var(--color-rose)', color: '#fff' }}>
                  <Trash2 size={13} strokeWidth={2.5}/>
                </button>
                <button onClick={onCancelDelete} aria-label="Cancelar"
                  className="w-8 h-8 rounded-lg border border-border text-text-4 hover:bg-bg flex items-center justify-center transition">
                  <X size={13} strokeWidth={2.5}/>
                </button>
              </>
            ) : (
              <>
                <button onClick={onEdit} aria-label="Editar serviço"
                  className="w-8 h-8 rounded-lg border border-border text-text-4 hover:bg-bg hover:text-text-2 flex items-center justify-center transition">
                  <Edit3 size={13} strokeWidth={2}/>
                </button>
                <button onClick={onDelete} aria-label="Excluir serviço"
                  className="w-8 h-8 rounded-lg border border-border text-text-4 hover:bg-rose-soft hover:text-rose flex items-center justify-center transition">
                  <Trash2 size={13} strokeWidth={2}/>
                </button>
                <button
                  onClick={onToggle}
                  aria-label={servico.ativo ? 'Desativar serviço' : 'Ativar serviço'}
                  title={servico.ativo ? 'Desativar' : 'Ativar'}
                  className={`relative w-9 h-5 rounded-full transition-colors duration-200 flex-shrink-0 ml-1 ${
                    servico.ativo ? 'bg-green' : 'bg-border'
                  }`}>
                  <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-all duration-200 ${
                    servico.ativo ? 'left-[18px]' : 'left-0.5'
                  }`}/>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Tela principal ────────────────────────────────────────────

export default function ServicosPage() {
  const empresaAtiva = useEmpresaAtiva();
  const [servicos,    setServicos]    = useState<Servico[]>([]);
  const [categorias,  setCategorias]  = useState<CategoriaCustom[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [empresaId,   setEmpresaId]   = useState<string | null>(null);
  const [modal,       setModal]       = useState<ModalState | null>(null);
  const [gerenciarCategorias, setGerenciarCategorias] = useState(false);
  const [colapsos,    setColapsos]    = useState<Set<string>>(new Set(CATEGORIAS.map(c => c.key)));
  const [busca,       setBusca]       = useState('');
  const [excluindoId,   setExcluindoId]   = useState<string | null>(null);
  const [toastErro,     setToastErro]     = useState('');
  const [erroCarga,     setErroCarga]     = useState('');
  // Exclusão recusada porque o serviço já foi usado: oferece Desativar (igual ao app).
  const [usadoServico,  setUsadoServico]  = useState<Servico | null>(null);
  const [toastSucesso,  setToastSucesso]  = useState('');

  const { pode } = usePermissoes();
  const podeGerenciar = pode('servicos.gerenciar');

  function toggleColapso(key: string) {
    setColapsos(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      setEmpresaId(membro.empresa_id);
      const [{ data: servs, error: errServs }, { data: cats, error: errCats }] = await Promise.all([
        supabase.from('servicos').select('*')
          .eq('empresa_id', membro.empresa_id).order('categoria').order('nome'),
        supabase.from('categorias_servico').select('*')
          .eq('empresa_id', membro.empresa_id).order('nome'),
      ]);
      if (errServs || errCats) {
        // Sem a lista certa, nunca mostra zeros nem "Nenhum serviço" (e categorias faltando
        // jogariam serviços de categoria personalizada no grupo errado).
        setErroCarga(errServs
          ? mensagemErroBanco(errServs, 'carregar os serviços')
          : mensagemErroBanco(errCats, 'carregar as categorias'));
        setLoading(false);
        return;
      }
      setServicos((servs ?? []) as Servico[]);
      const catsList = (cats ?? []) as CategoriaCustom[];
      setCategorias(catsList);
      setColapsos(prev => { const n = new Set(prev); catsList.forEach(c => n.add(c.id)); return n; });
      setLoading(false);
    })();
  }, []);

  async function excluirServico(s: Servico) {
    setExcluindoId(null);
    if (!empresaId) return;
    try {
      await excluirServicoConferido(supabase, empresaId, s.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Não foi possível excluir o serviço.';
      if (msg === MSG_SERVICO_USADO && s.ativo) { setUsadoServico(s); return; }
      setToastErro(msg);
      setTimeout(() => setToastErro(''), 4500);
      return;
    }
    setServicos(prev => prev.filter(x => x.id !== s.id));
    setToastSucesso(`Serviço "${s.nome}" excluído.`);
    setTimeout(() => setToastSucesso(''), 3500);
  }

  async function toggleAtivo(s: Servico) {
    const { data: alterados, error } = await supabase.from('servicos').update({ ativo: !s.ativo }).eq('id', s.id).select('id');
    if (error || !alterados || alterados.length === 0) {
      setToastErro(mensagemErroBanco(error ?? { code: '42501' }, 'alterar o serviço'));
      setTimeout(() => setToastErro(''), 4500);
      return;
    }
    setServicos(prev => prev.map(x => x.id === s.id ? { ...x, ativo: !x.ativo } : x));
  }

  function onSalvo(novo: Servico) {
    const chaveOrd = (s: Servico) => s.categoria ?? s.categoria_id ?? '';
    setServicos(prev => {
      const existe = prev.find(x => x.id === novo.id);
      const lista = existe ? prev.map(x => x.id === novo.id ? novo : x) : [...prev, novo];
      return lista.sort((a, b) => chaveOrd(a).localeCompare(chaveOrd(b)) || a.nome.localeCompare(b.nome));
    });
    setModal(null);
  }

  const total  = servicos.length;
  const ativos = servicos.filter(s => s.ativo).length;

  // Grupos: 8 built-ins na ordem fixa + personalizadas por nome.
  const gruposBase: {
    chave: string; label: string; cor: string; bg: string;
    iconeBuiltin?: CategoriaKey; iconeCustom?: string; categoriaKey?: CategoriaKey; categoriaId?: string;
  }[] = [
    ...CATEGORIAS.map(c => ({
      chave: c.key as string, label: c.label, cor: c.cor, bg: c.bg,
      iconeBuiltin: c.key, categoriaKey: c.key,
    })),
    ...categorias.map(c => ({
      chave: c.id, label: c.nome, cor: c.cor, bg: bgDaCor(c.cor),
      iconeCustom: c.icone, categoriaId: c.id,
    })),
  ];
  // Busca por nome do serviço ou da categoria; dentro de cada categoria, sempre A → Z.
  const buscando = busca.trim().length > 0;
  const porCategoria = gruposBase.map(grupo => ({
    grupo,
    items: servicos
      .filter(s => resolverCategoriaServico(s.categoria, s.categoria_id, categorias).chave === grupo.chave)
      .filter(s => casaBusca(busca, s.nome, grupo.label))
      .sort((a, b) => compararNome(a.nome, b.nome)),
  })).filter(g => g.items.length > 0);

  return (
    <div className="bm-page">
      {/* Toasts */}
      {toastErro && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-3 rounded-2xl shadow-lg font-semibold text-sm pointer-events-none"
          style={{ background: 'var(--color-rose)', color: '#fff', fontFamily: 'var(--font-sans)' }}>
          {toastErro}
        </div>
      )}
      {toastSucesso && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-3 rounded-2xl shadow-lg font-semibold text-sm pointer-events-none"
          style={{ background: 'var(--color-green)', color: '#fff', fontFamily: 'var(--font-sans)' }}>
          {toastSucesso}
        </div>
      )}

      {usadoServico && (
        <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setUsadoServico(null)}/>
          <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm p-6 flex flex-col gap-4">
            <p className="font-serif text-lg text-text">Não foi possível excluir</p>
            <p className="text-sm text-text-2">{MSG_SERVICO_USADO}</p>
            <div className="flex gap-3">
              <button onClick={() => setUsadoServico(null)}
                className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
                Cancelar
              </button>
              <button onClick={() => { const s = usadoServico; setUsadoServico(null); toggleAtivo(s); }}
                className="flex-1 h-10 rounded-xl text-white text-sm font-bold transition"
                style={{ background: 'var(--color-rose)' }}>
                Desativar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header Bellamore */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6 bm-mobile-page-header">
        <div>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5, fontWeight: 700, color: 'var(--color-ink3)', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 2 }}>Catálogo</p>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(22px, 5.5vw, 30px)', fontWeight: 600, color: 'var(--color-ink)', letterSpacing: '-0.01em', lineHeight: 1.05 }}>Serviços</h1>
        </div>
        <div className="flex gap-2 pt-1 bm-mobile-page-actions">
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="mobileHeader"
            className="bm-mobile-header-export"
            definicao={definicaoServicos()}
            getLinhas={() => servicos.map(s => ({ nome: s.nome, categoria: resolverCategoriaServico(s.categoria, s.categoria_id, categorias).label, duracao: formatarDuracao(s.duracao_minutos), preco: s.preco, custo: s.custo, ativo: s.ativo }))}
          />
          {podeGerenciar && (
            <>
              <button onClick={() => setGerenciarCategorias(true)}
                title="Gerenciar categorias"
                className="flex items-center gap-1.5 px-3 h-10 rounded-2xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
                <Tags size={15} strokeWidth={2}/> Categorias
              </button>
              <button onClick={() => setModal({ modo: 'criar' })} className="press flex items-center gap-2 px-4 h-10 rounded-2xl text-white text-sm font-bold"
                style={{ background: 'var(--color-primary)', boxShadow: '0 6px 20px rgba(44,23,80,0.18)', fontFamily: 'var(--font-sans)' }}>
                <Plus size={15} strokeWidth={2.5}/> Novo serviço
              </button>
            </>
          )}
        </div>
      </div>

      {erroCarga ? (
        <div className="text-center py-10 rounded-2xl" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
          <p className="text-sm mb-3" style={{ color: 'var(--color-rose)' }}>{erroCarga}</p>
          <button onClick={() => window.location.reload()} className="text-sm font-bold" style={{ color: 'var(--color-accent)' }}>
            Tentar de novo
          </button>
        </div>
      ) : (<>
      {/* Stats */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
          {[1,2,3].map(i => <div key={i} className="rounded-2xl p-4" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}><Sk className="h-7 w-12 mb-2"/><Sk className="h-3 w-16"/></div>)}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
          {[
            { label: 'Total',    value: total,          color: 'var(--color-primary)', bg: 'var(--color-primary-soft)', icon: Layers  },
            { label: 'Ativos',   value: ativos,         color: 'var(--color-green)',   bg: 'var(--color-green-soft)',   icon: Zap     },
            { label: 'Inativos', value: total - ativos, color: 'var(--color-ink3)',    bg: 'var(--color-bg2)',          icon: EyeOff  },
          ].map(({ label, value, color, bg, icon: Icon }, i) => (
            <div key={label} className="bm-stagger rounded-2xl p-4 flex items-center gap-3"
              style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', boxShadow: '0 2px 6px rgba(44,23,80,0.06)', '--bm-i': i, '--bm-step': '55ms' } as React.CSSProperties}>
              <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: bg }}>
                <Icon size={18} style={{ color }} strokeWidth={1.8}/>
              </div>
              <div>
                <p style={{ fontFamily: 'var(--font-sans)', fontSize: 22, fontWeight: 700, lineHeight: 1, color }}>{value}</p>
                <p style={{ fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-ink3)', marginTop: 2 }}>{label}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lista */}
      {loading ? (
        <div className="flex flex-col gap-8">
          {[1,2].map(group => (
            <div key={group}>
              {/* Cabeçalho da categoria */}
              <div className="flex items-center gap-2.5 mb-3 rounded-2xl px-2.5 py-2 border border-border">
                <Sk className="w-9 h-9 rounded-xl flex-shrink-0"/>
                <Sk className="h-3.5 w-20"/>
                <Sk className="h-3 w-14 ml-auto"/>
              </div>
              {/* Cards */}
              <div className="flex flex-col gap-2">
                {[1,2,3].map(i => (
                  <div key={i} className="bg-surface border border-border rounded-2xl p-4 shadow-sm flex items-center gap-4">
                    <Sk className="w-9 h-9 rounded-xl flex-shrink-0"/>
                    <div className="flex-1 flex flex-col gap-2">
                      <Sk className="h-4 w-36"/>
                      <Sk className="h-3 w-52"/>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <Sk className="h-4 w-16"/>
                      <Sk className="h-3 w-10"/>
                    </div>
                    <Sk className="w-8 h-[18px] rounded-full flex-shrink-0"/>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (<>
      {servicos.length > 0 && (
        <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar serviço ou categoria" className="mb-6"/>
      )}
      {servicos.length === 0 ? (
        <div className="text-center py-16 rounded-2xl" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
          <IconOutros size={32} style={{ margin: '0 auto 12px', color: 'var(--color-ink4)' }} strokeWidth={1.5}/>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 14, color: 'var(--color-ink3)', marginBottom: podeGerenciar ? 12 : 0 }}>Nenhum serviço cadastrado ainda.</p>
          {podeGerenciar && (
            <button onClick={() => setModal({ modo: 'criar' })} style={{ fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 700, color: 'var(--color-accent)' }}>
              + Cadastrar primeiro serviço
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {buscando && porCategoria.length === 0 && (
            <p className="text-center py-10 text-sm text-text-3">Nenhum serviço encontrado para “{busca.trim()}”.</p>
          )}
          {porCategoria.map(({ grupo, items }) => {
            // Buscando, todas as categorias com resultado ficam abertas.
            const colapsado = !buscando && colapsos.has(grupo.chave);
            return (
              <div key={grupo.chave}>
                {/* Header da categoria */}
                <div className="flex items-center gap-2.5 mb-3 rounded-2xl pl-2.5 pr-2 py-2"
                  style={{ background: grupo.bg, border: `1px solid ${grupo.cor}30` }}>
                  <button
                    onClick={() => toggleColapso(grupo.chave)}
                    className="flex items-center gap-2.5 flex-1 min-w-0 group"
                    title={colapsado ? 'Expandir' : 'Colapsar'}>
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm" style={{ background: grupo.cor }}>
                      {grupo.iconeCustom
                        ? <CategoriaIconCustom name={grupo.iconeCustom} size={17} strokeWidth={2} style={{ color: '#fff' }}/>
                        : <CategoriaIcon categoria={grupo.iconeBuiltin ?? 'outros'} size={17} strokeWidth={2} style={{ color: '#fff' }}/>}
                    </div>
                    <span style={{ fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 800, letterSpacing: '0.02em', color: grupo.cor }}>
                      {grupo.label}
                    </span>
                    <span style={{ fontFamily: 'var(--font-sans)', fontSize: 11.5, fontWeight: 600, color: 'var(--color-ink3)' }}>
                      {items.length} {items.length === 1 ? 'serviço' : 'serviços'}
                    </span>
                    <ChevronDown
                      size={15} strokeWidth={2.5}
                      style={{ color: grupo.cor, transition: 'transform 0.2s', transform: colapsado ? 'rotate(-90deg)' : 'rotate(0deg)', flexShrink: 0 }}/>
                  </button>
                  {podeGerenciar && (
                    <button
                      onClick={() => setModal(grupo.categoriaId
                        ? { modo: 'criar', categoriaId: grupo.categoriaId }
                        : { modo: 'criar', categoria: grupo.categoriaKey })}
                      title={`Novo serviço em ${grupo.label}`}
                      className="w-7 h-7 rounded-xl flex items-center justify-center border transition flex-shrink-0"
                      style={{ borderColor: `${grupo.cor}40`, color: grupo.cor, background: 'var(--color-surface)' }}>
                      <Plus size={13} strokeWidth={2.5}/>
                    </button>
                  )}
                </div>

                {/* Cards — colapsa com animação suave */}
                <div style={{ display: 'grid', gridTemplateRows: colapsado ? '0fr' : '1fr', transition: 'grid-template-rows 0.22s ease' }}>
                  <div className="overflow-hidden">
                    <div className="flex flex-col gap-2 pt-0">
                      {items.map((s, i) => (
                        <div key={s.id} className="bm-stagger" style={{ '--bm-i': i, '--bm-step': '55ms' } as React.CSSProperties}>
                          <ServicoCard
                            servico={s}
                            resolvida={resolverCategoriaServico(s.categoria, s.categoria_id, categorias)}
                            podeGerenciar={podeGerenciar}
                            onToggle={() => toggleAtivo(s)}
                            onEdit={() => setModal({ modo: 'editar', servico: s })}
                            excluindo={excluindoId === s.id}
                            onDelete={() => excluindoId === s.id ? excluirServico(s) : setExcluindoId(s.id)}
                            onCancelDelete={() => setExcluindoId(null)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </>)}
      </>)}

      {/* Modal */}
      {modal && empresaId && (
        <ServicoModal
          empresaId={empresaId}
          state={modal}
          customs={categorias}
          onClose={() => setModal(null)}
          onSalvo={onSalvo}
          onCustomCriada={(c) => setCategorias(prev => [...prev, c].sort((a, b) => a.nome.localeCompare(b.nome)))}/>
      )}

      {gerenciarCategorias && (
        <CategoriasManagerModal
          customs={categorias}
          contarUso={(id) => servicos.filter(s => s.categoria_id === id).length}
          onClose={() => setGerenciarCategorias(false)}
          onAtualizada={(c) => setCategorias(prev => prev.map(x => x.id === c.id ? c : x))}
          onExcluida={(id) => {
            setCategorias(prev => prev.filter(x => x.id !== id));
            setServicos(prev => prev.map(s => s.categoria_id === id ? { ...s, categoria_id: null, categoria: null } : s));
          }}/>
      )}
    </div>
  );
}
