'use client';

/**
 * @file pacotes/page.tsx
 * Módulo de Pacotes — catálogo, vendidos e relatório de utilização (Paridade Serviços e Pacotes).
 *
 * ## Abas
 * - Catálogo  : cadastro (PacoteForm) e venda (VenderPacoteModal) dos pacotes
 * - Vendidos  : pacotes das clientes; filtros Todos, Ativos, Concluídos, Expirados e "A cobrar"
 * - Relatório : utilização e receita (RelatorioPacotes), carregado só ao abrir a aba
 *
 * ## Regras (as mesmas do app)
 * - cargas paginadas e com erro conferido: shared/pacotes-consultas.ts (erro → "—" e aviso, nunca zeros)
 * - validade, saldo e status exibido: shared/pacotes.ts (statusPacoteCliente, saldoSessoes, rotuloValidade)
 * - venda: VenderPacoteModal → venderPacote (096), "Cobrar agora" ou "Cobrar na comanda"
 * - excluir vendido: excluirPacoteCliente (096); sem a 096, o caminho antigo conferido (lib/pacotes-web.ts)
 * - permissões: catálogo `pacotes.gerenciar`; vender e excluir vendido `pacotes.vender`; sessões
 *   `pacotes.vender` ou `agenda.gerenciar_outras` (a RLS da 093 confere cada escrita)
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { X, Trash2, Edit3, Check, Gift, AlertCircle, Tag } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { format, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import { usePermissoes } from '@/components/PermissoesProvider';
import { ExportButton } from '@/components/ExportButton';
import { Sk } from '@/components/Skeleton';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SmoothTabs } from '@/components/SmoothTabs';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { PacoteForm } from '@/components/pacotes/PacoteForm';
import { VenderPacoteModal } from '@/components/pacotes/VenderPacoteModal';
import { GerenciarSessoes, type PacoteParaSessoes } from '@/components/pacotes/GerenciarSessoes';
import { RelatorioPacotes } from '@/components/pacotes/RelatorioPacotes';
import { definicaoPacotesCatalogo, definicaoPacotesVendidos, definicaoPacotesUtilizacao } from '@shared/exportacao/pacotes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import {
  carregarCatalogoPacotes, carregarPacotesVendidos, carregarRelatorioUtilizacao, marcarComboUtilizado, pacotesDaMesmaVenda,
  tem096 as detectar096, type PacoteCatalogo, type PacoteVendido, type RelatorioUtilizacao,
} from '@shared/pacotes-consultas';
import { excluirPacoteCliente, excluirVendaPacotes, MSG_VENDA_VARIOS_PACOTES, ErroPacote, SemMigration096, MSG_VENDIDO_A_COBRAR } from '@shared/pacotes-venda';
import {
  rotuloValidade, saldoSessoes, podeExcluirPacoteVendido, resumoSaldoPacote, statusPacoteCliente, totalSessoes, filtrarVendidos, rotuloStatusVendido, estaACobrar,
  textoExcluirVendido, MSG_SESSOES_USADAS, MSG_EXCLUSAO_SEM_096, TITULO_EXCLUIR_VENDIDO, type FiltroVendidos, type StatusPacoteCliente,
  textoVendidosVazio,
} from '@shared/pacotes';
import { acoesPacoteVendido } from '@shared/permissoes';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { hojeBRT, somarMeses, somarDias, rotuloMesAno } from '@shared/periodos';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { formatarMoeda } from '@shared/moeda';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

type Servico = { id: string; nome: string; preco: number };

/** Pacote vendido com o status exibido e o saldo calculados pela regra única. */
type Vendido = PacoteVendido & {
  statusExibido: StatusPacoteCliente;
  /** null = ilimitado; combo não usa. */
  total: number | null;
  usadas: number;
};

const STATUS_CFG: Record<StatusPacoteCliente, { label: string; cls: string }> = {
  ativo:     { label: 'Ativo',     cls: 'bg-green-soft text-green'     },
  concluido: { label: 'Concluído', cls: 'bg-primary-soft text-primary' },
  expirado:  { label: 'Expirado',  cls: 'bg-red-soft text-red'         },
  cancelado: { label: 'Cancelado', cls: 'bg-bg text-text-3'            },
};

const fmtData = (d: string | null) => (d ? format(parseISO(d), 'dd/MM/yyyy') : 'Sem validade');
const msgErro = (e: unknown, acao: string) =>
  e instanceof ErroPacote ? e.message : mensagemErroBanco(e as { code?: string; message?: string }, acao);

function enriquecer(v: PacoteVendido, hoje: string): Vendido {
  const combo = !v.pacote.controla_sessoes;
  const saldo = saldoSessoes(v.pacote.servicos, v.usos, combo);
  return {
    ...v,
    statusExibido: statusPacoteCliente({ data_validade: v.data_validade, status: v.status, combo }, saldo, v.usos.length, hoje),
    total: combo ? null : totalSessoes(v.pacote.servicos),
    usadas: v.usos.length,
  };
}

// ── Página principal ──────────────────────────────────────────

export default function PacotesPage() {
  const empresaAtiva = useEmpresaAtiva();
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [aba,       setAba]       = useState<'catalogo' | 'vendidos' | 'relatorio'>('catalogo');

  const { pode, isOwner, papel } = usePermissoes();
  const podeGerenciarCatalogo = pode('pacotes.gerenciar');
  const podeVender = pode('pacotes.vender');
  // Pacote vendido (excluir, combo, sessões): regra única de shared, igual à RLS (093/096).
  // B11: "Excluir" também para gestora/dona (o banco aceita `pacotes.vender` OU gestora/dona, 100).
  const acoesVendido = { ...acoesPacoteVendido(pode), excluir: podeExcluirPacoteVendido(podeVender, isOwner ? 'owner' : papel) };

  // Dados (null = não carregou: erro mostra "—", nunca zero)
  const [pacotes,   setPacotes]   = useState<PacoteCatalogo[] | null>(null);
  const [vendidosRaw, setVendidosRaw] = useState<PacoteVendido[] | null>(null);
  const [servicos,  setServicos]  = useState<Servico[]>([]);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [tem096,    setTem096]    = useState<boolean | null | undefined>(undefined);
  const reqRef = useRef(0);

  // Relatório (carregado só com a aba aberta)
  const [relatorio, setRelatorio] = useState<RelatorioUtilizacao | null>(null);
  const [relLoading, setRelLoading] = useState(false);
  const [relErro, setRelErro] = useState<string | null>(null);
  const [relVersao, setRelVersao] = useState(0);

  const [filtroStatus, setFiltroStatus] = useState<FiltroVendidos>('todos');

  // Modais
  const [modalPacote,  setModalPacote]  = useState<PacoteCatalogo | 'novo' | null>(null);
  const [modalVender,  setModalVender]  = useState<PacoteCatalogo | null>(null);
  const [modalSessao,  setModalSessao]  = useState<PacoteParaSessoes | null>(null);
  const [confirmExcluir, setConfirmExcluir] = useState<PacoteCatalogo | null>(null);
  const [confirmExcluirVenda, setConfirmExcluirVenda] = useState<Vendido | null>(null);
  // Erro da exclusão da venda inteira: fica no modal (não fecha) para a pessoa ler.
  const [erroExcluirVenda, setErroExcluirVenda] = useState('');
  const [excluindo,      setExcluindo]      = useState(false);
  const [marcando,       setMarcando]       = useState<string | null>(null);

  const [toast, setToast] = useState<{ msg: string; tone: 'green' | 'rose' } | null>(null);
  function showToast(msg: string, tone: 'green' | 'rose' = 'green') {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 4000);
  }

  // ── Empresa
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const data = { empresa_id: empresaAtiva.empresaId };
      if (data) setEmpresaId(data.empresa_id);
    })();
    detectar096(supabase).then(setTem096);
  }, []);

  // ── Cargas (contador de requisição: resposta antiga nunca sobrescreve a nova)
  const carregar = useCallback(async (empId: string) => {
    const req = ++reqRef.current;
    setLoading(true);
    const [rPac, rVend, rServ] = await Promise.allSettled([
      carregarCatalogoPacotes(supabase, empId),
      carregarPacotesVendidos(supabase, empId),
      buscarTodasOuLancar<Servico>((de, ate) => supabase.from('servicos').select('id, nome, preco')
        .eq('empresa_id', empId).eq('ativo', true).order('nome').order('id').range(de, ate)),
    ]);
    if (req !== reqRef.current) return;
    const falha = (r: PromiseSettledResult<unknown>, acao: string) =>
      r.status === 'rejected' ? mensagemErroBanco(r.reason as { message?: string }, acao) : null;
    setErroCarga(falha(rPac, 'carregar os pacotes') ?? falha(rVend, 'carregar os pacotes vendidos') ?? falha(rServ, 'carregar os serviços'));
    setPacotes(rPac.status === 'fulfilled' ? rPac.value : null);
    setVendidosRaw(rVend.status === 'fulfilled' ? rVend.value : null);
    if (rServ.status === 'fulfilled') setServicos(rServ.value);
    setLoading(false);
    setRelVersao(v => v + 1);
  }, []);

  useEffect(() => { if (empresaId) carregar(empresaId); }, [empresaId, carregar]);

  // ── Relatório: só com a aba aberta (e recarrega depois de cada mudança)
  useEffect(() => {
    if (aba !== 'relatorio' || !empresaId) return;
    let vivo = true;
    setRelLoading(true);
    carregarRelatorioUtilizacao(supabase, empresaId)
      .then(r => { if (vivo) { setRelatorio(r); setRelErro(null); } })
      .catch(e => { if (vivo) { setRelatorio(null); setRelErro(mensagemErroBanco(e as { message?: string }, 'carregar o relatório')); } })
      .finally(() => { if (vivo) setRelLoading(false); });
    return () => { vivo = false; };
  }, [aba, empresaId, relVersao]);

  const recarregar = () => { if (empresaId) carregar(empresaId); };

  // ── Vendidos com status/saldo da regra única
  const vendidos = useMemo<Vendido[] | null>(() => {
    if (!vendidosRaw) return null;
    const hoje = hojeBRT();
    return vendidosRaw.map(v => enriquecer(v, hoje));
  }, [vendidosRaw]);
  const listaVendidos = vendidos ?? [];
  // Busca (Catálogo: pacote ou serviço · Vendidos: cliente ou pacote), sem acento/maiúscula.
  const [buscaPac, setBuscaPac] = useState('');
  const vendidosFiltrados = useMemo(
    () => filtrarPorBusca(filtrarVendidos(listaVendidos, filtroStatus), buscaPac, v => [v.cliente.nome, v.pacote.nome]),
    [listaVendidos, filtroStatus, buscaPac],
  );
  const pacotesVisiveis = useMemo(
    () => (pacotes ? filtrarPorBusca(pacotes, buscaPac, p => [p.nome, ...p.servicos.map(s => s.nome)]) : []),
    [pacotes, buscaPac],
  );
  const conta = (f: FiltroVendidos) => (vendidos ? String(filtrarVendidos(vendidos, f).length) : '—');

  // ── Stats ("—" com erro)
  const stat = (v: number | null) => (v == null ? '—' : String(v));
  const totalAtivos   = pacotes ? pacotes.filter(p => p.ativo).length : null;
  const totalVendidos = vendidos ? vendidos.length : null;
  const emAndamento   = vendidos ? vendidos.filter(v => v.statusExibido === 'ativo').length : null;
  // Mês dos números de venda (padrão do dono, 2026-12): vendas realizadas no mês + total vendido.
  // A venda conta no mês do início do pacote (data da venda). "Vencem em 15 dias": em andamento com
  // validade entre hoje e hoje + 15 (Brasília).
  const [mesPac, setMesPac] = useState(() => hojeBRT().slice(0, 7));
  const vendasDoMes = vendidos ? vendidos.filter(v => (v.data_inicio ?? '').slice(0, 7) === mesPac) : null;
  const valorVendasMes = vendasDoMes ? vendasDoMes.reduce((s, v) => s + Math.round(Number(v.valor_pago ?? 0) * 100), 0) / 100 : null;
  const vencem15 = useMemo(() => {
    if (!vendidos) return null;
    const hoje = hojeBRT(); const limite = somarDias(hoje, 15);
    return vendidos.filter(v => v.statusExibido === 'ativo' && v.data_validade && v.data_validade >= hoje && v.data_validade <= limite).length;
  }, [vendidos]);
  const sessoesRestantes = vendidos
    ? vendidos.filter(v => v.statusExibido === 'ativo' && v.total != null).reduce((s, v) => s + Math.max(0, (v.total ?? 0) - v.usadas), 0)
    : null;

  // ── Catálogo
  async function toggleAtivo(p: PacoteCatalogo) {
    if (!empresaId) return;
    const { data: alterados, error } = await supabase.from('pacotes').update({ ativo: !p.ativo })
      .eq('id', p.id).eq('empresa_id', empresaId).select('id');
    if (error || !alterados || alterados.length === 0) {
      showToast(mensagemErroBanco(error ?? { code: '42501' }, 'alterar o pacote'), 'rose');
      return;
    }
    recarregar();
  }

  function pedirExclusao(p: PacoteCatalogo) {
    if (!vendidos) { showToast('Não foi possível conferir se o pacote já foi vendido. Recarregue a tela.', 'rose'); return; }
    if (vendidos.some(v => v.pacote.id === p.id)) { showToast('Pacote já foi vendido — desative em vez de excluir.', 'rose'); return; }
    setConfirmExcluir(p);
  }
  async function excluirPacote() {
    if (!empresaId || !confirmExcluir) return;
    setExcluindo(true);
    const { data: apagados, error } = await supabase.from('pacotes')
      .delete().eq('id', confirmExcluir.id).eq('empresa_id', empresaId).select('id');
    setExcluindo(false);
    setConfirmExcluir(null);
    if (error || !apagados || apagados.length === 0) { showToast(mensagemErroBanco(error ?? { code: '42501' }, 'excluir o pacote'), 'rose'); return; }
    showToast('Pacote excluído.');
    recarregar();
  }

  // ── Excluir pacote vendido: pela função (096), que acerta a venda ligada; sem ela, o caminho antigo.
  function pedirExclusaoVenda(v: Vendido) {
    if (v.usadas > 0) { showToast(MSG_SESSOES_USADAS, 'rose'); return; }
    if (tem096 === false) { showToast(MSG_EXCLUSAO_SEM_096, 'rose'); return; }
    setErroExcluirVenda('');
    setConfirmExcluirVenda(v);
  }
  /** Quantos pacotes a venda do pacote em confirmação tem (mais de 1: só sai inteira). */
  const pacotesNaVenda = confirmExcluirVenda ? pacotesDaMesmaVenda(vendidosRaw ?? [], confirmExcluirVenda) : 1;
  // Só oferece "Excluir a venda inteira" para venda com vários pacotes fora da comanda; com comanda_id
  // segue o fluxo de um pacote (o banco recusa com a mensagem de comanda).
  const vendaInteira = !!confirmExcluirVenda && pacotesNaVenda > 1 && !!confirmExcluirVenda.venda_id && !confirmExcluirVenda.comanda_id;
  async function excluirVendaInteira() {
    if (!empresaId || !confirmExcluirVenda?.venda_id) return;
    setExcluindo(true);
    setErroExcluirVenda('');
    try {
      await excluirVendaPacotes(supabase, empresaId, confirmExcluirVenda.venda_id);
      showToast('Venda excluída.');
      setConfirmExcluirVenda(null);
      recarregar();
    } catch (e) {
      setErroExcluirVenda(msgErro(e, 'excluir a venda de pacotes'));
    } finally {
      setExcluindo(false);
    }
  }
  async function excluirVenda() {
    if (!empresaId || !confirmExcluirVenda) return;
    if (vendaInteira) { await excluirVendaInteira(); return; }
    const id = confirmExcluirVenda.id;
    setExcluindo(true);
    try {
      try {
        await excluirPacoteCliente(supabase, empresaId, id);
      } catch (e) {
        // Sem a 096 a exclusão fica indisponível: o caminho antigo deixava a venda no faturamento.
        if (e instanceof SemMigration096) throw new ErroPacote(MSG_EXCLUSAO_SEM_096);
        throw e;
      }
      showToast('Pacote vendido excluído.');
      recarregar();
    } catch (e) {
      showToast(msgErro(e, 'excluir o pacote vendido'), 'rose');
    } finally {
      setExcluindo(false);
      setConfirmExcluirVenda(null);
    }
  }

  // ── Combo utilizado (sem flip otimista: só muda depois que o banco confirmou)
  async function marcarCombo(id: string) {
    if (!empresaId || marcando) return;
    setMarcando(id);
    const falha = await marcarComboUtilizado(supabase, empresaId, id);
    setMarcando(null);
    if (falha) { showToast(falha, 'rose'); return; }
    recarregar();
  }

  const abrirSessoes = (v: Vendido) => setModalSessao({
    id: v.id, cliente: v.cliente, total: v.total,
    pacote: { nome: v.pacote.nome, servicos: v.pacote.servicos.map(s => ({ servico_id: s.servico_id, nome: s.nome })) },
  });

  // ── Render
  return (
    <div className="bm-page">
      {toast && (
        <div className={`fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 text-white px-5 py-3 rounded-2xl shadow-lg font-semibold text-sm pointer-events-none max-w-[92vw] ${toast.tone === 'green' ? 'bg-green' : 'bg-red'}`}>
          {toast.tone === 'green' ? <Check size={16} strokeWidth={2.5}/> : <AlertCircle size={16} strokeWidth={2.5}/>} {toast.msg}
        </div>
      )}

      {/* Header (padrão do dono, 2026-12): olho no canto; mês em pílula à esquerda, Exportar e "+ Novo pacote" por último. */}
      <CabecalhoTela titulo="Pacotes">
        <SeletorMes rotulo={rotuloMesAno(mesPac)} onAnterior={() => setMesPac(m => somarMeses(m, -1))} onSeguinte={() => setMesPac(m => somarMeses(m, 1))}/>
        <div className="flex items-center gap-2 ml-auto">
          {aba === 'catalogo' && pacotes && (
            <ExportButton
              disabled={loading || !!erroCarga}
              variant="icone"
              definicao={definicaoPacotesCatalogo()}
              getLinhas={() => pacotes.map(p => ({ nome: p.nome, preco: p.preco, validadeDias: p.validade_dias, servicos: p.servicos.map(s => ({ nome: s.nome, quantidade: s.quantidade })), ativo: p.ativo }))}
            />
          )}
          {aba === 'vendidos' && vendidos && (
            <ExportButton
              disabled={loading || !!erroCarga}
              variant="icone"
              definicao={definicaoPacotesVendidos()}
              getLinhas={() => vendidosFiltrados.map(v => ({ cliente: v.cliente.nome, pacote: v.pacote.nome, usadas: v.usadas, totalSessoes: v.total, valorPago: v.valor_pago, inicio: v.data_inicio, validade: v.data_validade, status: rotuloStatusVendido(v) }))}
            />
          )}
          {aba === 'relatorio' && relatorio && (
            <ExportButton
              disabled={relLoading || !!relErro || !!erroCarga}
              variant="icone"
              definicao={definicaoPacotesUtilizacao()}
              getLinhas={() => relatorio?.porPacote ?? []}
            />
          )}
          {podeGerenciarCatalogo && <BotaoCriar rotulo="Novo pacote" onClick={() => setModalPacote('novo')}/>}
        </div>
      </CabecalhoTela>

      {erroCarga && (
        <div className="flex items-center gap-2 bg-red-soft rounded-xl px-3 py-2.5 border border-red/20 mb-4">
          <AlertCircle size={14} className="text-red flex-shrink-0"/>
          <p className="text-sm text-red flex-1">{erroCarga}</p>
          <button onClick={recarregar} className="text-xs font-bold text-primary underline flex-shrink-0">Tentar de novo</button>
        </div>
      )}

      {/* Números: vendas do mês em destaque + catálogo, em andamento e vencendo em 15 dias */}
      <div className="rounded-2xl p-4 mb-6 max-w-xl" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border-soft)', boxShadow: '0 2px 6px rgba(44,23,80,0.06)' }}>
        <p className="text-[10.5px] font-bold uppercase tracking-wide text-text-3">Vendas realizadas no mês</p>
        {loading ? <Sk className="h-7 w-40 mt-1.5"/> : (
          <div className="flex items-baseline gap-2.5 mt-1">
            <p style={{ fontFamily: 'var(--font-sans)', fontSize: 26, fontWeight: 800, color: 'var(--color-primary)', letterSpacing: '-0.03em' }}>{stat(vendasDoMes ? vendasDoMes.length : null)}</p>
            <p className="text-sm font-bold text-text-2"><Secret>{valorVendasMes == null ? '—' : formatarMoeda(valorVendasMes)}</Secret></p>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3.5 border-t border-border">
          {[
            { label: 'pacotes ativos no catálogo', v: stat(totalAtivos), color: 'var(--color-ink)'    },
            { label: 'em andamento',               v: stat(emAndamento), color: 'var(--color-accent)' },
            { label: 'vencem em 15 dias',          v: stat(vencem15),    color: 'var(--color-amber)'  },
          ].map(({ label, v, color }) => (
            <div key={label} className="min-w-0">
              {loading ? <Sk className="h-5 w-8 mb-1"/> : <p style={{ fontSize: 16, fontWeight: 700, color, fontFamily: 'var(--font-sans)' }}>{v}</p>}
              <p className="text-[10.5px] leading-tight text-text-3">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Abas */}
      <SmoothTabs
        variant="underline"
        className="mb-6"
        tabs={[
          { key: 'catalogo',  label: 'Catálogo' },
          { key: 'vendidos',  label: `Vendidos (${stat(totalVendidos)})` },
          { key: 'relatorio', label: 'Relatório' },
        ]}
        active={aba}
        onChange={key => setAba(key as typeof aba)}
      />

      {aba !== 'relatorio' && (
        <BarraBusca valor={buscaPac} onChange={setBuscaPac} className="mb-4"
          placeholder={aba === 'catalogo' ? 'Buscar pacote ou serviço' : 'Buscar por cliente ou pacote'}/>
      )}

      {/* ══════════ TAB: CATÁLOGO ══════════ */}
      {aba === 'catalogo' && (
        loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1,2,3].map(i => <Sk key={i} className="h-48 rounded-2xl"/>)}
          </div>
        ) : !pacotes ? null : pacotes.length === 0 ? (
          <div className="text-center py-16">
            <Gift size={36} className="mx-auto mb-3 text-text-4"/>
            <p className="text-text-3 text-sm">Nenhum pacote criado ainda.</p>
            {podeGerenciarCatalogo && (
              <button onClick={() => setModalPacote('novo')}
                className="mt-4 px-5 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 transition">
                Criar primeiro pacote
              </button>
            )}
          </div>
        ) : pacotesVisiveis.length === 0 ? (
          <p className="text-center py-12 text-sm text-text-3">Nenhum pacote encontrado para “{buscaPac.trim()}”.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pacotesVisiveis.map((p, idx) => {
              const total = totalSessoes(p.servicos);
              return (
                <div key={p.id} className={`bm-stagger bg-surface border rounded-2xl p-5 shadow-sm flex flex-col gap-3 transition ${!p.ativo ? 'opacity-60 border-border' : 'border-border hover:border-accent/40'}`}
                  style={{ '--bm-i': idx, '--bm-step': '60ms' } as React.CSSProperties}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-text">{p.nome}</h3>
                      <p className="text-xs text-text-3 mt-0.5">{rotuloValidade(p.validade_dias)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${p.ativo ? 'bg-green-soft text-green' : 'bg-bg text-text-4'}`}>
                        {p.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                      {!p.controla_sessoes && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-accent-soft text-accent">Combo</span>
                      )}
                    </div>
                  </div>

                  <p className="text-2xl font-bold text-text" style={{ letterSpacing: '-0.02em' }}>{fmtBRL(p.preco)}</p>

                  <div className="flex flex-col gap-1 flex-1">
                    {p.servicos.length === 0 ? (
                      <p className="text-xs text-text-4">Nenhum serviço vinculado</p>
                    ) : p.servicos.map(s => (
                      <div key={s.servico_id} className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0"/>
                        <span className="text-xs text-text-2 truncate">{s.nome}</span>
                        <span className="text-xs text-text-4 ml-auto flex-shrink-0">{s.quantidade ?? '∞'}×</span>
                      </div>
                    ))}
                    {!p.controla_sessoes ? null : total == null ? (
                      <p className="text-xs font-semibold text-primary mt-1">Sessões ilimitadas</p>
                    ) : total > 0 && (
                      <p className="text-xs font-semibold text-text-3 mt-1">{total} sessões no total</p>
                    )}
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-border">
                    {podeVender && (
                      <button
                        onClick={() => p.ativo && p.servicos.length > 0 && setModalVender(p)}
                        disabled={!p.ativo || p.servicos.length === 0}
                        title={p.servicos.length === 0 ? 'Adicione serviços antes de vender' : ''}
                        className="flex-1 h-8 rounded-lg bg-primary text-white text-xs font-semibold hover:opacity-90 transition disabled:opacity-40">
                        {p.servicos.length === 0 ? '⚠ Sem serviços' : 'Vender'}
                      </button>
                    )}
                    {podeGerenciarCatalogo && (
                      <>
                        <button onClick={() => setModalPacote(p)} title="Editar pacote"
                          className="w-8 h-8 rounded-lg border border-border hover:bg-bg flex items-center justify-center text-text-3 transition">
                          <Edit3 size={13}/>
                        </button>
                        <button onClick={() => toggleAtivo(p)} title={p.ativo ? 'Desativar' : 'Reativar'}
                          className="w-8 h-8 rounded-lg border border-border hover:bg-bg flex items-center justify-center text-text-3 transition">
                          {p.ativo ? <X size={13}/> : <Check size={13}/>}
                        </button>
                        <button onClick={() => pedirExclusao(p)} title="Excluir pacote"
                          className="w-8 h-8 rounded-lg border border-border hover:bg-red-soft hover:border-red/30 flex items-center justify-center text-text-3 hover:text-red transition">
                          <Trash2 size={13}/>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* ══════════ TAB: VENDIDOS ══════════ */}
      {aba === 'vendidos' && (
        <div>
          <div className="overflow-x-auto no-scrollbar mb-4 -mx-1 px-1">
            <SmoothTabs
              variant="pill"
              tabs={[
                { key: 'todos',     label: `Todos (${conta('todos')})`           },
                { key: 'ativo',     label: `Ativos (${conta('ativo')})`          },
                { key: 'concluido', label: `Concluídos (${conta('concluido')})`  },
                { key: 'expirado',  label: `Expirados (${conta('expirado')})`    },
                { key: 'a_cobrar',  label: `A cobrar (${conta('a_cobrar')})`     },
              ]}
              active={filtroStatus}
              onChange={k => setFiltroStatus(k as FiltroVendidos)}
            />
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1,2,3,4].map(i => <Sk key={i} className="h-52 rounded-2xl"/>)}
            </div>
          ) : !vendidos ? null : vendidosFiltrados.length === 0 ? (
            <div className="text-center py-12">
              <Tag size={28} className="mx-auto mb-2 text-text-4"/>
              <p className="text-sm text-text-3">
                {buscaPac.trim() ? `Nenhum pacote vendido encontrado para “${buscaPac.trim()}”.` : textoVendidosVazio(filtroStatus)}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {vendidosFiltrados.map((v, idx) => {
                const ilimitado = v.total === null;
                const pct       = v.total != null && v.total > 0 ? (v.usadas / v.total) * 100 : 0;
                const statusCfg = STATUS_CFG[v.statusExibido];
                const restantes = v.total != null ? Math.max(0, v.total - v.usadas) : null;
                const resumo    = resumoSaldoPacote(v.pacote.servicos, v.usadas);
                const corBarra  = pct >= 100 ? '#16A34A' : pct >= 70 ? '#D97706' : '#7C3AED';
                const aCobrar   = estaACobrar(v);

                return (
                  <div key={v.id} className="bm-stagger bg-surface border border-border rounded-2xl p-5 shadow-sm flex flex-col gap-4"
                    style={{ '--bm-i': idx, '--bm-step': '60ms' } as React.CSSProperties}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-text truncate">{v.cliente.nome}</p>
                        <p className="text-xs text-text-3 mt-0.5 truncate">{v.pacote.nome}</p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {aCobrar && (
                          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-amber-soft text-amber" title={MSG_VENDIDO_A_COBRAR}>A cobrar</span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${statusCfg.cls}`}>{statusCfg.label}</span>
                        {acoesVendido.excluir && (
                          <button onClick={() => pedirExclusaoVenda(v)} title="Excluir pacote vendido"
                            className="w-7 h-7 rounded-lg border border-border hover:bg-red-soft hover:border-red/30 flex items-center justify-center text-text-3 hover:text-red transition">
                            <Trash2 size={12}/>
                          </button>
                        )}
                      </div>
                    </div>

                    {!v.pacote.controla_sessoes ? (
                      <div className="flex flex-col gap-1">
                        <span className="inline-flex self-start text-[10px] font-bold px-2 py-0.5 rounded-full bg-accent-soft text-accent mb-1">Combo</span>
                        {v.pacote.servicos.length === 0 ? (
                          <p className="text-xs text-text-4">Nenhum serviço vinculado</p>
                        ) : v.pacote.servicos.map(s => (
                          <div key={s.servico_id} className="flex items-center gap-1.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0"/>
                            <span className="text-xs text-text-2 truncate">{s.nome}</span>
                            <span className="text-xs text-text-4 ml-auto flex-shrink-0">{s.quantidade ?? '∞'}×</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-end justify-between mb-2">
                          <div>
                            <span className="text-3xl font-bold text-text">{v.usadas}</span>
                            <span className="text-lg text-text-3">/{ilimitado ? '∞' : v.total}</span>
                            <span className="text-xs text-text-3 ml-1.5">sessões</span>
                          </div>
                          {ilimitado && v.statusExibido === 'ativo' && (
                            <span className="text-xs font-semibold text-primary">{resumo.texto}</span>
                          )}
                          {restantes !== null && restantes > 0 && v.statusExibido === 'ativo' && (
                            <span className="text-xs font-semibold text-text-3">{restantes} restante{restantes !== 1 ? 's' : ''}</span>
                          )}
                          {!ilimitado && pct >= 100 && (
                            <span className="text-xs font-bold text-green flex items-center gap-1"><Check size={11} strokeWidth={3}/>Concluído</span>
                          )}
                        </div>
                        {ilimitado ? (
                          <div className="h-2.5 rounded-full" style={{ background: 'var(--color-primary-soft)' }}/>
                        ) : (v.total ?? 0) > 0 ? (
                          <div className="h-2.5 bg-bg rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(pct, 100)}%`, background: corBarra }}/>
                          </div>
                        ) : (
                          <div className="h-2.5 bg-bg rounded-full"/>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-bg rounded-xl p-3">
                        <p className="text-[10px] text-text-3 uppercase tracking-wide mb-0.5">Válido até</p>
                        <p className="text-sm font-semibold text-text">{fmtData(v.data_validade)}</p>
                      </div>
                      <div className="bg-bg rounded-xl p-3">
                        <p className="text-[10px] text-text-3 uppercase tracking-wide mb-0.5">{aCobrar ? 'Valor a cobrar' : 'Valor pago'}</p>
                        <p className="text-sm font-semibold text-text">{v.valor_pago != null ? fmtBRL(v.valor_pago) : '—'}</p>
                      </div>
                    </div>

                    {v.statusExibido === 'ativo' && !v.pacote.controla_sessoes && acoesVendido.marcarCombo && (
                      <button onClick={() => marcarCombo(v.id)} disabled={marcando === v.id}
                        className="w-full h-9 rounded-xl bg-green text-white text-xs font-bold hover:opacity-90 transition disabled:opacity-50">
                        {marcando === v.id ? 'Salvando...' : 'Marcar como utilizado'}
                      </button>
                    )}
                    {v.pacote.controla_sessoes && (
                      <div className="flex flex-col gap-1.5">
                        <p className="text-[10px] text-text-4 text-center">Sessões são registradas automaticamente ao concluir agendamentos.</p>
                        {acoesVendido.gerenciarSessoes && (
                          <button onClick={() => abrirSessoes(v)}
                            className="w-full h-8 rounded-xl border border-border text-text-3 text-xs font-semibold hover:bg-bg transition">
                            Gerenciar sessões
                          </button>
                        )}
                      </div>
                    )}
                    {v.observacao && (
                      <p className="text-xs text-text-4 italic -mt-2">&quot;{v.observacao}&quot;</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════ TAB: RELATÓRIO ══════════ */}
      {aba === 'relatorio' && (
        <RelatorioPacotes
          relatorio={relatorio}
          loading={relLoading}
          erro={relErro}
          sessoesRestantes={sessoesRestantes}
          onTentarDeNovo={() => setRelVersao(v => v + 1)}
        />
      )}

      {/* ── Modais ── */}
      {modalPacote !== null && empresaId && (
        <PacoteForm
          pacote={modalPacote === 'novo' ? null : modalPacote}
          jaVendido={modalPacote !== 'novo' && !!vendidos && vendidos.some(v => v.pacote.id === modalPacote.id)}
          vendidosIndisponivel={!vendidos}
          servicos={servicos}
          empresaId={empresaId}
          onClose={() => setModalPacote(null)}
          onSalvo={() => { setModalPacote(null); recarregar(); }}
        />
      )}

      {modalVender && empresaId && (
        <VenderPacoteModal
          empresaId={empresaId}
          pacotes={[modalVender]}
          pacoteInicialId={modalVender.id}
          padraoCobranca="agora"
          tem096={tem096}
          onClose={() => setModalVender(null)}
          onVendido={r => {
            setModalVender(null);
            recarregar();
            setAba('vendidos');
            if (r.cobranca === 'comanda') setFiltroStatus('a_cobrar');
            if (r.aviso) showToast(r.aviso, 'rose');
          }}
        />
      )}

      {modalSessao && empresaId && (
        <GerenciarSessoes
          pc={modalSessao}
          empresaId={empresaId}
          podeLancarAvulsa={acoesVendido.lancarAvulsa}
          vincularDeOutras={acoesVendido.vincularDeOutras}
          onChanged={recarregar}
          onClose={() => setModalSessao(null)}
        />
      )}

      <ConfirmDialog
        open={confirmExcluir !== null}
        title="Excluir pacote?"
        message={`"${confirmExcluir?.nome}" será removido permanentemente do catálogo. Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={excluindo}
        onConfirm={excluirPacote}
        onCancel={() => setConfirmExcluir(null)}
      />

      <ConfirmDialog
        open={confirmExcluirVenda !== null}
        title={TITULO_EXCLUIR_VENDIDO}
        message={confirmExcluirVenda
          ? (vendaInteira
              ? MSG_VENDA_VARIOS_PACOTES(pacotesNaVenda)
              : textoExcluirVendido({ pacote: confirmExcluirVenda.pacote.nome, cliente: confirmExcluirVenda.cliente.nome, aCobrar: estaACobrar(confirmExcluirVenda) }))
            + (erroExcluirVenda ? ` ${erroExcluirVenda}` : '')
          : ''}
        confirmLabel={vendaInteira ? 'Excluir a venda inteira' : 'Excluir'}
        variant="danger"
        loading={excluindo}
        onConfirm={excluirVenda}
        onCancel={() => setConfirmExcluirVenda(null)}
      />
    </div>
  );
}
