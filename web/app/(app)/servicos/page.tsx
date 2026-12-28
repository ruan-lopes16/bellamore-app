'use client';

import { ModalTeclado } from '@/components/ModalTeclado';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Suspense, useState, useEffect, useEffectEvent } from 'react';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { Plus, Clock, X, Trash2, Package2, ChevronRight, NotebookPen, Pencil } from 'lucide-react';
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
import { CategoriaEditorModal } from '@/components/CategoriaEditorModal';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { SmoothTabs } from '@/components/SmoothTabs';
import { useRouter } from 'next/navigation';
import { usePermissoes } from '@/components/PermissoesProvider';
import { ModelosObservacao } from '@/components/observacoes/ModelosObservacao';
import { atualizarModelos, useModelosObs } from '@/components/observacoes/useObservacoes';
import { camposDaObservacao, servicoDaObservacao } from '@shared/observacoes';
import {
  resolverCategoriaServico,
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
import { SucessoCheck } from '@/components/SucessoCheck';
import { pontoNoTema, tintaNoTema } from '@/lib/cores';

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

const inputClass = "w-full h-10 px-3.5 rounded-lg border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass = "block text-[12.5px] font-medium text-text-2 mb-1.5";

// ── Modal criar / editar ──────────────────────────────────────

type ModalState =
  | { modo: 'criar'; categoria?: CategoriaKey; categoriaId?: string }
  | { modo: 'editar'; servico: Servico };

function ServicoModal({ empresaId, state, customs, onClose, onSalvo, onCustomCriada, onAlternarAtivo, onExcluir, onObservacoes }: {
  empresaId: string;
  state: ModalState;
  customs: CategoriaCustom[];
  onClose: () => void;
  onSalvo: (s: Servico) => void;
  onCustomCriada: (c: CategoriaCustom) => void;
  /** Só na edição: desativar/ativar e excluir saíram da lista para cá. */
  onAlternarAtivo?: () => void;
  onExcluir?: () => void;
  /** Leva aos campos da observação deste serviço (115). */
  onObservacoes?: () => void;
}) {
  useScrollLock();
  const modelosObs = useModelosObs();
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
  const [confirmaExcluir, setConfirmaExcluir] = useState(false);

  // ── Insumos ────────────────────────────────────────────────
  const [produtos,    setProdutos]    = useState<{ id: string; nome: string; unidade: string }[]>([]);
  const [insumos,     setInsumos]     = useState<InsumoItem[]>([]);
  const [addProdId,   setAddProdId]   = useState('');
  // Receita gravada (ids de produto): a gravação é por diferença contra ela.
  const [insumosOriginais, setInsumosOriginais] = useState<string[]>([]);
  // Em edição, só deixa salvar depois de carregar os insumos (senão a sincronização apagaria a receita).
  const [insumosCarregados, setInsumosCarregados] = useState(!editando);
  const servicoId = editando?.id;

  useEffect(() => {
    let ativo = true;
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
      if (!ativo) return;
      if (errProds) setErro(mensagemErroBanco(errProds, 'carregar os produtos'));
      setProdutos(prods);

      // Busca insumos já vinculados (só no modo editar)
      if (servicoId) {
        const { data: ins, error: errInsCarga } = await supabase.from('servico_produtos')
          .select(SELECT_INSUMOS_SERVICO)
          .eq('servico_id', servicoId);
        if (!ativo) return;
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
    return () => { ativo = false; };
  }, [empresaId, servicoId]);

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

  const concluir = useEffectEvent(onSalvo);
  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => concluir(sucesso), 1300);
    return () => clearTimeout(t);
  }, [sucesso]);

  const catAtual = resolverCategoriaServico(categoria, categoriaId, customs);

  if (sucesso) {
    const catSucesso = resolverCategoriaServico(sucesso.categoria, sucesso.categoria_id, customs);
    return (
      <ModalTeclado aria-label="Serviço salvo" className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40"/>
        <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-2.5 py-10 px-6">
          <SucessoCheck icone={28} cor="var(--color-green)" fundo="var(--color-green-soft)" />
          <p className="text-[17px] font-semibold text-text">{editando ? 'Serviço atualizado' : 'Serviço criado'}</p>
          <p className="text-sm text-text-2 break-words max-w-full">{sucesso.nome}</p>
          <p className="text-xs text-text-4">{catSucesso.label} · {fmtBRL(sucesso.preco)}</p>
        </div>
      </ModalTeclado>
    );
  }

  return (
    <ModalTeclado aria-label="Serviço" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose}/>
      <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-lg max-h-[90dvh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-[17px] font-semibold text-text">
            {editando ? 'Editar serviço' : 'Novo serviço'}
          </h2>
          <button onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition" aria-label="Fechar">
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
              className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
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
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-medium">R$</span>
                <input value={preco} onChange={e => setPreco(e.target.value)}
                  inputMode="decimal" placeholder="0,00"
                  className={`${inputClass} pl-9`}/>
              </div>
            </div>
            <div>
              <label className={labelClass}>Custo <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-medium">R$</span>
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
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium border transition ${
                      ativo
                        ? 'bg-primary-soft border-transparent text-primary'
                        : 'bg-bg border-border text-text-3 hover:border-accent'
                    }`}>
                    <Clock size={11} strokeWidth={2}/>
                    {label}
                  </button>
                );
              })}
              <button type="button"
                onClick={() => setDuracaoPersonal(true)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium border transition ${
                  duracaoPersonal
                    ? 'bg-primary-soft border-transparent text-primary'
                    : 'bg-bg border-border text-text-3 hover:border-accent'
                }`}>
                <Clock size={11} strokeWidth={2}/>
                Personalizada
              </button>
            </div>
            {duracaoPersonal && (
              <div className="rounded-lg p-3 flex items-center gap-3 flex-wrap" style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border-soft)' }}>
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
          <div className="rounded-lg px-3.5 py-3 flex items-center gap-3 border border-border bg-bg">
            {catAtual.iconeCustom
              ? <CategoriaIconCustom name={catAtual.iconeCustom} size={22} strokeWidth={1.6} style={{ color: tintaNoTema(catAtual.cor), flexShrink: 0 }}/>
              : <CategoriaIcon categoria={catAtual.iconeBuiltin ?? 'outros'} size={22} strokeWidth={1.6} style={{ color: tintaNoTema(catAtual.cor), flexShrink: 0 }}/>}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-text break-words">{nome || 'Nome do serviço'}</p>
              <p className="text-xs text-text-3 mt-0.5">
                {formatarDuracao(duracao)} · {preco ? fmtBRL(lerPrecoServico(preco) || 0) : 'Preço não definido'}
              </p>
            </div>
          </div>

          {/* Observação do atendimento: os campos ficam na aba Observações */}
          {editando && onObservacoes && modelosObs.disponivel && (() => {
            const dono = modelosObs.servicos.find(s => s.id === servicoDaObservacao(modelosObs.modelos, editando.id));
            const nomes = dono ? camposDaObservacao(modelosObs.modelos, dono).map(c => c.nome).join(', ') : '';
            return (
              <div className="obs-atalho">
                <span className="pc-icone"><NotebookPen size={18} aria-hidden/></span>
                <span><b>Observação do atendimento</b><small>{nomes || 'Sem campos ainda'}</small></span>
                <button type="button" className="cmd-botao pequeno" onClick={onObservacoes}>Mudar</button>
              </div>
            );
          })()}

          {/* Insumos */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Package2 size={14} className="text-text-3" strokeWidth={2}/>
              <label className={labelClass} style={{ marginBottom: 0 }}>Insumos consumidos</label>
              <span className="text-xs text-text-4">(opcional)</span>
            </div>
            <p className="text-xs text-text-4 mb-3">
              Produtos debitados do estoque ao concluir um agendamento deste serviço.
            </p>

            {/* Lista de insumos */}
            {insumos.length > 0 && (
              <div className="flex flex-col gap-2 mb-3">
                {insumos.map(ins => (
                  <div key={ins.produto_id} className="flex items-center gap-2 bg-bg rounded-lg px-3 py-2">
                    <span className="flex-1 text-sm text-text break-words">{ins.nome}</span>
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
        <div className="flex flex-wrap items-center gap-2 px-5 py-4 border-t border-border flex-shrink-0">
          {editando && (onAlternarAtivo || onExcluir) && (
            <div className="flex items-center gap-2 w-full sm:w-auto mb-1 sm:mb-0">
              {confirmaExcluir ? (
                <>
                  <span className="text-[13px] font-medium" style={{ color: 'var(--color-rose)' }}>Excluir este serviço?</span>
                  <button type="button" onClick={onExcluir}
                    className="press h-9 px-3 rounded-lg text-on-solid text-[13px] font-semibold" style={{ background: 'var(--color-rose)' }}>
                    Excluir
                  </button>
                  <button type="button" onClick={() => setConfirmaExcluir(false)}
                    className="h-9 px-3 rounded-lg border border-border text-text-2 text-[13px] font-medium hover:bg-bg transition">
                    Não
                  </button>
                </>
              ) : (
                <>
                  {onAlternarAtivo && (
                    <button type="button" onClick={onAlternarAtivo}
                      className="h-9 px-3 rounded-lg border border-border text-text-2 text-[13px] font-medium hover:bg-bg transition">
                      {editando.ativo ? 'Desativar' : 'Ativar'}
                    </button>
                  )}
                  {onExcluir && (
                    <button type="button" onClick={() => setConfirmaExcluir(true)} aria-label="Excluir serviço"
                      className="h-9 px-3 rounded-lg border border-border text-[13px] font-medium hover:bg-bg transition inline-flex items-center gap-1.5"
                      style={{ color: 'var(--color-rose)' }}>
                      <Trash2 size={13} strokeWidth={2}/> Excluir
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          <div className="flex gap-2 ml-auto w-full sm:w-auto">
            <button onClick={onClose}
              className="flex-1 sm:flex-none h-10 px-4 rounded-lg border border-border text-text-2 text-[13.5px] font-medium hover:bg-bg transition">
              Cancelar
            </button>
            <button onClick={salvar} disabled={!podeSalvar || salvando}
              className="press flex-1 sm:flex-none h-10 px-4 rounded-lg text-on-solid text-[13.5px] font-semibold transition disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}>
              {salvando ? 'Salvando...' : editando ? 'Salvar alterações' : 'Criar serviço'}
            </button>
          </div>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Linha de serviço ──────────────────────────────────────────

const PAINEL = 'rounded-[10px] border border-border bg-surface';

/** Margem sobre o preço, a partir do custo de insumos informado (null sem custo). */
function margemServico(s: Servico): number | null {
  if (!(s.custo > 0) || !(s.preco > 0)) return null;
  return Math.round((1 - s.custo / s.preco) * 100);
}

function Inativo() {
  return (
    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] whitespace-nowrap"
      style={{ background: 'var(--color-bg)', color: 'var(--color-ink3)' }}>
      Inativo
    </span>
  );
}

/** Linha da lista: no computador uma linha de tabela; no celular nome, categoria e preço. Clicar abre a edição. */
function LinhaServico({ servico, resolvida, modo, onAbrir }: {
  servico: Servico;
  resolvida: CategoriaResolvida;
  modo: 'tabela' | 'lista';
  /** Sem `servicos.gerenciar` a linha não abre nada. */
  onAbrir?: () => void;
}) {
  const margem = margemServico(servico);
  const inativo = !servico.ativo;

  if (modo === 'tabela') {
    return (
      <tr onClick={onAbrir} className={`${onAbrir ? 'cursor-pointer hover:bg-[var(--color-bg)]' : ''} transition-colors`}
        style={{ opacity: inativo ? 0.6 : 1 }}>
        <td className="px-4 py-3">
          {/* max-w no div (não no td): texto truncado não alarga a tabela em telas menores */}
          <div className="max-w-[200px] xl:max-w-[340px]">
            <div className="flex items-center gap-2 min-w-0">
              {onAbrir ? <button type="button" className="text-left text-[13.5px] font-semibold text-text break-words" aria-label={`Editar serviço ${servico.nome}`}>{servico.nome}</button> : <span className="text-[13.5px] font-semibold text-text break-words">{servico.nome}</span>}
              {inativo && <Inativo/>}
            </div>
            {servico.descricao && <p className="text-[12px] text-text-3 break-words mt-0.5">{servico.descricao}</p>}
          </div>
        </td>
        <td className="hidden xl:table-cell px-4 py-3">
          <span className="inline-flex items-center gap-2 text-[13px] text-text-2 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: pontoNoTema(resolvida.cor) }}/>
            {resolvida.label}
          </span>
        </td>
        <td className="px-4 py-3 text-right text-[13px] text-text-2 whitespace-nowrap">{formatarDuracao(servico.duracao_minutos)}</td>
        <td className="px-4 py-3 text-right text-[13.5px] font-semibold text-text tabular-nums whitespace-nowrap">{fmtBRL(servico.preco)}</td>
        <td className="px-4 py-3 text-right text-[13px] text-text-2 tabular-nums whitespace-nowrap">{servico.custo > 0 ? fmtBRL(servico.custo) : '—'}</td>
        <td className="px-4 py-3 text-right text-[13px] text-text-2 tabular-nums">{margem === null ? '—' : `${margem}%`}</td>
        <td className="pr-3 w-8 text-text-4">{onAbrir && <ChevronRight size={15}/>}</td>
      </tr>
    );
  }

  return (
    <button type="button" onClick={onAbrir} disabled={!onAbrir}
      className="w-full flex items-center gap-3 px-4 py-3 text-left disabled:cursor-default"
      style={{ opacity: inativo ? 0.6 : 1 }}>
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: pontoNoTema(resolvida.cor) }}/>
      <span className="flex-1 min-w-0">
        <span className="block text-[13.5px] font-semibold text-text break-words">{servico.nome}</span>
        <span className="block text-[12px] text-text-3 break-words">
          {resolvida.label} · {formatarDuracao(servico.duracao_minutos)}{inativo ? ' · Inativo' : ''}
        </span>
      </span>
      <span className="text-[13.5px] font-semibold text-text tabular-nums whitespace-nowrap">{fmtBRL(servico.preco)}</span>
    </button>
  );
}

// ── Categorias ────────────────────────────────────────────────

type GrupoCategoria = {
  chave: string; label: string; cor: string;
  categoriaKey?: CategoriaKey; categoriaId?: string;
};

/** Lista das categorias: as fixas só informam; as da empresa abrem o editor. */
function CategoriasModal({ grupos, contagem, onEditar, onNova, onClose }: {
  grupos: GrupoCategoria[];
  contagem: Record<string, number>;
  onEditar: (categoriaId: string) => void;
  onNova: () => void;
  onClose: () => void;
}) {
  useScrollLock();
  return (
    <ModalTeclado aria-label="Categorias" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose}/>
      <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-md max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-[17px] font-semibold text-text">Categorias</h2>
          <button onClick={onClose} aria-label="Fechar"
            className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>
        <div className="overflow-y-auto flex-1 divide-y divide-[var(--color-border-soft)]">
          {grupos.map(g => (
            <div key={g.chave} className="flex items-center gap-3 px-5 py-2.5">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: pontoNoTema(g.cor) }}/>
              <span className="flex-1 min-w-0 text-[13.5px] text-text break-words">{g.label}</span>
              <span className="text-[12px] text-text-3 tabular-nums">
                {contagem[g.chave] ?? 0} {(contagem[g.chave] ?? 0) === 1 ? 'serviço' : 'serviços'}
              </span>
              {g.categoriaId ? (
                <button type="button" onClick={() => onEditar(g.categoriaId!)} aria-label={`Editar categoria ${g.label}`}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-text-3 hover:bg-bg hover:text-text transition">
                  <Pencil size={14} strokeWidth={2}/>
                </button>
              ) : (
                <span className="w-8 text-center text-[11px] text-text-4">Fixa</span>
              )}
            </div>
          ))}
        </div>
        <div className="px-5 py-4 border-t border-border flex-shrink-0">
          <button type="button" onClick={onNova}
            className="press w-full h-10 rounded-lg text-on-solid text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5"
            style={{ background: 'var(--color-primary)' }}>
            <Plus size={15} strokeWidth={2.4}/> Nova categoria
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Tela principal ────────────────────────────────────────────

export default function ServicosPage() {
  const router = useRouter();
  const empresaAtiva = useEmpresaAtiva();
  const [servicos,    setServicos]    = useState<Servico[]>([]);
  const [categorias,  setCategorias]  = useState<CategoriaCustom[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [empresaId,   setEmpresaId]   = useState<string | null>(null);
  const [modal,       setModal]       = useState<ModalState | null>(null);
  const [categoriaEditor, setCategoriaEditor] = useState<{ categoria: CategoriaCustom | null } | null>(null);
  const [busca,       setBusca]       = useState('');
  const [filtroCat,   setFiltroCat]   = useState<string>('todos');
  const [verCategorias, setVerCategorias] = useState(false);
  const [toastErro,     setToastErro]     = useState('');
  const [erroCarga,     setErroCarga]     = useState('');
  // Exclusão recusada porque o serviço já foi usado: oferece Desativar (igual ao app).
  const [usadoServico,  setUsadoServico]  = useState<Servico | null>(null);
  const [toastSucesso,  setToastSucesso]  = useState('');

  const { pode } = usePermissoes();
  const podeGerenciar = pode('servicos.gerenciar');
  /** Aba Observações: campos por categoria e serviço. Só com a 115 e para quem gerencia serviços. */
  const { disponivel: temObs } = useModelosObs();
  const [aba, setAba] = useState<'servicos' | 'observacoes'>('servicos');
  const [servicoObs, setServicoObs] = useState<string | null>(null);
  const vendoObs = aba === 'observacoes' && podeGerenciar && temObs;

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      setEmpresaId(membro.empresa_id);
      const [{ data: servs, error: errServs }, { data: cats, error: errCats }] = await Promise.all([
        supabase.from('servicos').select('*')
          .eq('empresa_id', membro.empresa_id).order('categoria').order('nome'),
        supabase.from('categorias_servico').select('*')
          .eq('empresa_id', membro.empresa_id).order('nome'),
      ]);
      if (!ativo) return;
      if (errServs || errCats) {
        // Sem a lista certa, nunca mostra zeros nem "Nenhum serviço" (e categorias faltando
        // jogariam serviços de categoria personalizada no grupo errado).
        setErroCarga(errServs
          ? mensagemErroBanco(errServs, 'carregar os serviços')
          : mensagemErroBanco(errCats, 'carregar as categorias'));
        setLoading(false);
        return;
      }
      setErroCarga('');
      setServicos((servs ?? []) as Servico[]);
      const catsList = (cats ?? []) as CategoriaCustom[];
      setCategorias(catsList);
      setLoading(false);
    })();
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId]);

  async function excluirServico(s: Servico) {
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
    void atualizarModelos();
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
    void atualizarModelos();
    setToastSucesso(`Serviço "${s.nome}" ${s.ativo ? 'desativado' : 'ativado'}.`);
    setTimeout(() => setToastSucesso(''), 3500);
  }

  function onSalvo(novo: Servico) {
    void atualizarModelos();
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

  // Grupos: 8 fixas na ordem fixa + as da empresa por nome.
  const grupos: GrupoCategoria[] = [
    ...CATEGORIAS.map(c => ({ chave: c.key as string, label: c.label, cor: c.cor, categoriaKey: c.key })),
    ...categorias.map(c => ({ chave: c.id, label: c.nome, cor: c.cor, categoriaId: c.id })),
  ];
  const ordemGrupo = new Map(grupos.map((g, i) => [g.chave, i]));
  const comCategoria = servicos.map(s => ({ s, cat: resolverCategoriaServico(s.categoria, s.categoria_id, categorias) }));
  const contagem: Record<string, number> = {};
  for (const { cat } of comCategoria) contagem[cat.chave] = (contagem[cat.chave] ?? 0) + 1;
  // Filtros: só as categorias com serviço (a escolhida continua aparecendo mesmo vazia).
  const chips = grupos.filter(g => (contagem[g.chave] ?? 0) > 0 || g.chave === filtroCat);

  // Busca por nome do serviço ou da categoria; agrupado pela ordem das categorias e A → Z dentro de cada uma.
  const buscando = busca.trim().length > 0;
  const visiveis = comCategoria
    .filter(({ cat }) => filtroCat === 'todos' || cat.chave === filtroCat)
    .filter(({ s, cat }) => casaBusca(busca, s.nome, cat.label))
    .sort((a, b) => ((ordemGrupo.get(a.cat.chave) ?? 99) - (ordemGrupo.get(b.cat.chave) ?? 99)) || compararNome(a.s.nome, b.s.nome));

  const abrir = (s: Servico) => (podeGerenciar ? () => setModal({ modo: 'editar', servico: s }) : undefined);
  const novoServico = () => setModal(filtroCat === 'todos'
    ? { modo: 'criar' }
    : (grupos.find(g => g.chave === filtroCat)?.categoriaId
      ? { modo: 'criar', categoriaId: filtroCat }
      : { modo: 'criar', categoria: filtroCat as CategoriaKey }));

  return (
    <div className="bm-page">
      {/* Toasts */}
      {toastErro && (
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-[10px] shadow-lg font-medium text-[13.5px] pointer-events-none"
          style={{ background: 'var(--color-rose)', color: 'var(--color-on-solid)' }}>
          {toastErro}
        </div>
      )}
      {toastSucesso && (
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-[10px] shadow-lg font-medium text-[13.5px] pointer-events-none"
          style={{ background: 'var(--color-green)', color: 'var(--color-on-solid)' }}>
          {toastSucesso}
        </div>
      )}

      {usadoServico && (
        <ModalTeclado aria-label="Não foi possível excluir" aoFechar={() => setUsadoServico(null)} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setUsadoServico(null)}/>
          <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm p-6 flex flex-col gap-4">
            <p className="text-[17px] font-semibold text-text">Não foi possível excluir</p>
            <p className="text-[13.5px] text-text-2">{MSG_SERVICO_USADO}</p>
            <div className="flex gap-3">
              <button onClick={() => setUsadoServico(null)}
                className="flex-1 h-10 rounded-lg border border-border text-text-2 text-[13.5px] font-medium hover:bg-bg transition">
                Cancelar
              </button>
              <button onClick={() => { const s = usadoServico; setUsadoServico(null); toggleAtivo(s); }}
                className="press flex-1 h-10 rounded-lg text-on-solid text-[13.5px] font-semibold transition"
                style={{ background: 'var(--color-rose)' }}>
                Desativar
              </button>
            </div>
          </div>
        </ModalTeclado>
      )}

      <Suspense fallback={null}>
        <ParametroDeEntrada parametro="busca" abrir={valor => {
          setFiltroCat('todos');
          setBusca(valor);
        }} />
        <ParametroDeEntrada parametro="servico" abrir={setServicoObs} />
        <ParametroDeEntrada parametro="aba" abrir={valor => { if (valor === 'observacoes') setAba('observacoes'); }} />
      </Suspense>
      {/* Header (redesign Fichário, 2026-12): Exportar e Categorias no canto; busca e "Novo serviço" na linha 2. */}
      <CabecalhoTela titulo="Serviços e pacotes"
        apoio={loading || erroCarga ? undefined : `${ativos} ${ativos === 1 ? 'serviço ativo' : 'serviços ativos'}${total - ativos > 0 ? ` · ${total - ativos} ${total - ativos === 1 ? 'inativo' : 'inativos'}` : ''}`}
        acoesTopo={<>
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="icone"
            definicao={definicaoServicos()}
            getLinhas={() => servicos.map(s => ({ nome: s.nome, categoria: resolverCategoriaServico(s.categoria, s.categoria_id, categorias).label, duracao: formatarDuracao(s.duracao_minutos), preco: s.preco, custo: s.custo, ativo: s.ativo }))}
          />
          {podeGerenciar && (
            <button type="button" onClick={() => setVerCategorias(true)} disabled={loading || !!erroCarga}
              className="hidden md:inline-flex h-9 px-3.5 items-center rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2 hover:bg-bg transition disabled:opacity-50">
              Categorias
            </button>
          )}
        </>}
        abas={
          // Serviços e pacotes numa tela só (redesign Fichário, 2026-12): as abas de pacotes ficam em /pacotes.
          <SmoothTabs variant="underline"
            tabs={[
              { key: 'servicos',  label: 'Serviços' },
              { key: 'catalogo',  label: 'Pacotes' },
              { key: 'vendidos',  label: 'Pacotes vendidos' },
              ...(podeGerenciar && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active={vendoObs ? 'observacoes' : 'servicos'}
            onChange={key => { if (key === 'servicos' || key === 'observacoes') { setServicoObs(null); setAba(key); } else router.push(key === 'catalogo' ? '/pacotes' : `/pacotes?aba=${key}`); }}
          />
        }>
        {servicos.length > 0 && !vendoObs && (
          <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar serviço ou categoria" className="flex-1 min-w-[200px] sm:max-w-md"/>
        )}
        {podeGerenciar && !vendoObs && (
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setVerCategorias(true)} disabled={loading || !!erroCarga}
              className="md:hidden h-9 px-3 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2 disabled:opacity-50">
              Categorias
            </button>
            <BotaoCriar rotulo="Novo serviço" onClick={novoServico}/>
          </div>
        )}
      </CabecalhoTela>

      {erroCarga ? (
        <div className={`${PAINEL} text-center py-10`}>
          <p className="text-[13.5px] mb-3" style={{ color: 'var(--color-rose)' }}>{erroCarga}</p>
          <button onClick={() => window.location.reload()} className="text-[13.5px] font-semibold" style={{ color: 'var(--color-primary)' }}>
            Tentar de novo
          </button>
        </div>
      ) : loading ? (
        <div className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Sk className="h-4 w-44"/>
              <Sk className="h-3 w-24 ml-auto"/>
              <Sk className="h-4 w-16"/>
            </div>
          ))}
        </div>
      ) : vendoObs ? (
        <ModelosObservacao key={servicoObs ?? ''} categorias={grupos} servicoInicial={servicoObs} />
      ) : servicos.length === 0 ? (
        <div className={`${PAINEL} text-center py-14`}>
          <p className="text-[14px] text-text-3" style={{ marginBottom: podeGerenciar ? 12 : 0 }}>Nenhum serviço cadastrado ainda.</p>
          {podeGerenciar && (
            <button onClick={() => setModal({ modo: 'criar' })} className="text-[13.5px] font-semibold" style={{ color: 'var(--color-primary)' }}>
              + Cadastrar primeiro serviço
            </button>
          )}
        </div>
      ) : (<>
        {/* Categorias viram filtros (a edição fica no botão "Categorias") */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap mb-4" role="tablist" aria-label="Filtrar por categoria">
          {[{ chave: 'todos', label: 'Todos', n: total }, ...chips.map(g => ({ chave: g.chave, label: g.label, n: contagem[g.chave] ?? 0 }))].map(({ chave, label, n }) => {
            const on = filtroCat === chave;
            return (
              <button key={chave} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => setFiltroCat(chave)}
                className={`flex-shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition ${
                  on ? 'text-on-solid border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'
                }`}
                style={on ? { background: 'var(--color-primary)' } : undefined}>
                {label}
                <span className={`tabular-nums text-[12px] ${on ? 'text-on-solid/75' : 'text-text-4'}`}>{n}</span>
              </button>
            );
          })}
        </div>

        {visiveis.length === 0 ? (
          <div className={`${PAINEL} text-center py-10 text-[13.5px] text-text-3`}>
            {buscando ? <>Nenhum serviço encontrado para “{busca.trim()}”.</> : 'Nenhum serviço nesta categoria.'}
          </div>
        ) : (
          <div className={`${PAINEL} overflow-y-hidden overflow-x-auto`}>
            <table className="hidden lg:table w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Serviço</th>
                  <th className="hidden xl:table-cell px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Categoria</th>
                  <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Duração</th>
                  <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Preço</th>
                  <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Custo de insumos</th>
                  <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Margem</th>
                  <th className="w-8"/>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-soft)]">
                {visiveis.map(({ s, cat }) => (
                  <LinhaServico key={s.id} servico={s} resolvida={cat} modo="tabela" onAbrir={abrir(s)}/>
                ))}
              </tbody>
            </table>
            <div className="lg:hidden divide-y divide-[var(--color-border-soft)]">
              {visiveis.map(({ s, cat }) => (
                <LinhaServico key={s.id} servico={s} resolvida={cat} modo="lista" onAbrir={abrir(s)}/>
              ))}
            </div>
          </div>
        )}
      </>)}

      {verCategorias && (
        <CategoriasModal
          grupos={grupos}
          contagem={contagem}
          onClose={() => setVerCategorias(false)}
          onEditar={(id) => { setVerCategorias(false); setCategoriaEditor({ categoria: categorias.find(c => c.id === id) ?? null }); }}
          onNova={() => { setVerCategorias(false); setCategoriaEditor({ categoria: null }); }}/>
      )}

      {/* Modal */}
      {modal && empresaId && (
        <ServicoModal
          empresaId={empresaId}
          state={modal}
          customs={categorias}
          onClose={() => setModal(null)}
          onSalvo={onSalvo}
          onCustomCriada={(c) => setCategorias(prev => [...prev, c].sort((a, b) => a.nome.localeCompare(b.nome)))}
          onAlternarAtivo={modal.modo === 'editar' ? () => { const s = modal.servico; setModal(null); toggleAtivo(s); } : undefined}
          onExcluir={modal.modo === 'editar' ? () => { const s = modal.servico; setModal(null); excluirServico(s); } : undefined}
          onObservacoes={podeGerenciar && modal.modo === 'editar' ? () => { setServicoObs(modal.servico.id); setAba('observacoes'); setModal(null); } : undefined}/>
      )}

      {categoriaEditor && empresaId && (
        <CategoriaEditorModal
          empresaId={empresaId}
          categoria={categoriaEditor.categoria}
          nomesFixos={CATEGORIAS.map(c => c.label)}
          customs={categorias}
          usos={categoriaEditor.categoria ? servicos.filter(s => s.categoria_id === categoriaEditor.categoria!.id).length : 0}
          onClose={() => setCategoriaEditor(null)}
          onSalva={(c, nova) => {
            setCategorias(prev => (nova ? [...prev, c] : prev.map(x => x.id === c.id ? c : x)).sort((a, b) => a.nome.localeCompare(b.nome)));
            setCategoriaEditor(null);
          }}
          onExcluida={(id) => {
            setCategorias(prev => prev.filter(x => x.id !== id));
            setServicos(prev => prev.map(s => s.categoria_id === id ? { ...s, categoria_id: null, categoria: null } : s));
            setCategoriaEditor(null);
          }}/>
      )}
    </div>
  );
}
