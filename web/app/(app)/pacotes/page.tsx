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
import { Suspense, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Trash2, Check, AlertCircle, ChevronDown, Power } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { format, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import { usePermissoes } from '@/components/PermissoesProvider';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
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
import { useRouter, useSearchParams } from 'next/navigation';
import PacotesLoading from './loading';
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

const STATUS_CFG: Record<StatusPacoteCliente, { label: string; cor: string }> = {
  ativo:     { label: 'Ativo',     cor: 'var(--color-green)' },
  concluido: { label: 'Concluído', cor: 'var(--color-ink3)'  },
  expirado:  { label: 'Expirado',  cor: 'var(--color-rose)'  },
  cancelado: { label: 'Cancelado', cor: 'var(--color-ink4)'  },
};

const PAINEL = 'rounded-[10px] border border-border bg-surface';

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
  return <Suspense fallback={<PacotesLoading />}><Pacotes /></Suspense>;
}

function Pacotes() {
  const empresaAtiva = useEmpresaAtiva();
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [loading,   setLoading]   = useState(true);
  // A tela de Serviços pode abrir diretamente uma aba. Depois, vale a escolha local.
  const pedida = useSearchParams().get('aba');
  const [aba, setAba] = useState<'catalogo' | 'vendidos' | 'relatorio'>(
    pedida === 'vendidos' || pedida === 'relatorio' ? pedida : 'catalogo',
  );
  const router = useRouter();

  const { pode, isOwner, papel } = usePermissoes();
  const { disponivel: temObs } = useModelosObs();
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
  const [relErro, setRelErro] = useState<string | null>(null);
  const [relVersao, setRelVersao] = useState(0);
  const relLoading = !relatorio && !relErro;

  function atualizarRelatorio() {
    setRelatorio(null);
    setRelErro(null);
    setRelVersao(v => v + 1);
  }

  const [filtroStatus, setFiltroStatus] = useState<FiltroVendidos>('todos');
  // Celular: linha aberta (pacote do catálogo ou vendido) com as ações.
  const [abertoId, setAbertoId] = useState<string | null>(null);
  // Catálogo: Todos, só pacotes (controlam sessões) ou só combos.
  const [tipoCat, setTipoCat] = useState<'todos' | 'pacote' | 'combo'>('todos');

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
  }, []);

  useEffect(() => {
    let ativo = true;
    async function iniciar() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      setEmpresaId(empresaAtiva.empresaId);
      void carregar(empresaAtiva.empresaId);
    }
    void iniciar();
    detectar096(supabase).then(resultado => { if (ativo) setTem096(resultado); });
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId, carregar]);

  // ── Relatório: só com a aba aberta (e recarrega depois de cada mudança)
  useEffect(() => {
    if (aba !== 'relatorio' || !empresaId) return;
    let vivo = true;
    carregarRelatorioUtilizacao(supabase, empresaId)
      .then(r => { if (vivo) { setRelatorio(r); setRelErro(null); } })
      .catch(e => { if (vivo) { setRelatorio(null); setRelErro(mensagemErroBanco(e as { message?: string }, 'carregar o relatório')); } });
    return () => { vivo = false; };
  }, [aba, empresaId, relVersao]);

  function recarregar() {
    if (!empresaId) return;
    void carregar(empresaId);
    atualizarRelatorio();
  }

  // ── Vendidos com status/saldo da regra única
  const vendidos = useMemo<Vendido[] | null>(() => {
    if (!vendidosRaw) return null;
    const hoje = hojeBRT();
    return vendidosRaw.map(v => enriquecer(v, hoje));
  }, [vendidosRaw]);
  // Busca (Catálogo: pacote ou serviço · Vendidos: cliente ou pacote), sem acento/maiúscula.
  const [buscaPac, setBuscaPac] = useState('');
  const vendidosFiltrados = useMemo(
    () => filtrarPorBusca(filtrarVendidos(vendidos ?? [], filtroStatus), buscaPac, v => [v.cliente.nome, v.pacote.nome]),
    [vendidos, filtroStatus, buscaPac],
  );
  const doTipo = (p: PacoteCatalogo, t: 'todos' | 'pacote' | 'combo') =>
    t === 'todos' || (t === 'combo' ? !p.controla_sessoes : p.controla_sessoes);
  const pacotesVisiveis = useMemo(
    () => (pacotes ? filtrarPorBusca(pacotes.filter(p => doTipo(p, tipoCat)), buscaPac, p => [p.nome, ...p.servicos.map(s => s.nome)]) : []),
    [pacotes, buscaPac, tipoCat],
  );
  const conta = (f: FiltroVendidos) => (vendidos ? String(filtrarVendidos(vendidos, f).length) : '—');

  // ── Stats ("—" com erro)
  const stat = (v: number | null) => (v == null ? '—' : String(v));
  const totalAtivos   = pacotes ? pacotes.filter(p => p.ativo).length : null;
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
  const chip = (key: FiltroVendidos, label: string) => {
    const on = filtroStatus === key;
    return (
      <button key={key} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => setFiltroStatus(key)}
        className={`flex-shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition ${
          on ? 'text-on-solid border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'
        }`}
        style={on ? { background: 'var(--color-primary)' } : undefined}>
        {label}
        <span className={`tabular-nums text-[12px] ${on ? 'text-on-solid/75' : 'text-text-4'}`}>{conta(key)}</span>
      </button>
    );
  };
  const chipTipo = (key: 'todos' | 'pacote' | 'combo', label: string) => {
    const on = tipoCat === key;
    return (
      <button key={key} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => { setTipoCat(key); setAbertoId(null); }}
        className={`flex-shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition ${
          on ? 'text-on-solid border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'
        }`}
        style={on ? { background: 'var(--color-primary)' } : undefined}>
        {label}
        <span className={`tabular-nums text-[12px] ${on ? 'text-on-solid/75' : 'text-text-4'}`}>{pacotes ? pacotes.filter(p => doTipo(p, key)).length : '—'}</span>
      </button>
    );
  };
  /** Sessões do pacote vendido em texto curto: "3/10", "2/∞" ou "Combo". */
  const sessoesTexto = (v: Vendido) => (!v.pacote.controla_sessoes ? 'Combo' : `${v.usadas}/${v.total === null ? '∞' : v.total}`);
  const acoesDoVendido = (v: Vendido, compacto: boolean) => (
    <>
      {v.statusExibido === 'ativo' && !v.pacote.controla_sessoes && acoesVendido.marcarCombo && (
        <button onClick={() => marcarCombo(v.id)} disabled={marcando === v.id}
          className={`${compacto ? 'h-8 px-2.5' : 'h-10 flex-1'} rounded-lg border border-border bg-surface text-[12.5px] font-medium whitespace-nowrap hover:bg-bg transition disabled:opacity-50`}
          style={{ color: 'var(--color-green)' }}>
          {marcando === v.id ? 'Salvando...' : 'Marcar como utilizado'}
        </button>
      )}
      {v.pacote.controla_sessoes && acoesVendido.gerenciarSessoes && (
        <button onClick={() => abrirSessoes(v)} title="Sessões são registradas automaticamente ao concluir agendamentos."
          className={`${compacto ? 'h-8 px-2.5' : 'h-10 flex-1'} rounded-lg border border-border bg-surface text-[12.5px] font-medium whitespace-nowrap text-text-2 hover:bg-bg transition`}>
          Gerenciar sessões
        </button>
      )}
      {acoesVendido.excluir && (
        <button onClick={() => pedirExclusaoVenda(v)} title="Excluir pacote vendido" aria-label={`Excluir o pacote vendido de ${v.cliente.nome}`}
          className={`${compacto ? 'w-8 h-8' : 'w-10 h-10'} rounded-lg border border-border bg-surface flex items-center justify-center text-text-3 hover:text-[var(--color-rose)] transition flex-shrink-0`}>
          <Trash2 size={13}/>
        </button>
      )}
    </>
  );

  return (
    <div className="bm-page">
      {toast && (
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 text-on-solid px-5 py-3 rounded-[10px] shadow-lg font-medium text-[13.5px] pointer-events-none max-w-[92vw]"
          style={{ background: toast.tone === 'green' ? 'var(--color-green)' : 'var(--color-rose)' }}>
          {toast.tone === 'green' ? <Check size={16} strokeWidth={2.5}/> : <AlertCircle size={16} strokeWidth={2.5}/>} {toast.msg}
        </div>
      )}

      {/* Header (redesign Fichário, 2026-12): Exportar no canto; busca e "Novo pacote" na linha 2. */}
      <CabecalhoTela titulo="Serviços e pacotes"
        apoio={loading || erroCarga ? undefined : `${stat(totalAtivos)} no catálogo · ${stat(emAndamento)} em andamento`}
        acoesTopo={<>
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
        </>}
        abas={
          // Serviços e pacotes numa tela só (redesign Fichário, 2026-12): "Serviços" volta para /servicos.
          <SmoothTabs
            variant="underline"
            tabs={[
              { key: 'servicos',  label: 'Serviços' },
              { key: 'catalogo',  label: 'Pacotes' },
              { key: 'vendidos',  label: 'Pacotes vendidos' },
              ...(pode('servicos.gerenciar') && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active={aba}
            onChange={key => {
              if (key === 'servicos') return router.push('/servicos');
              if (key === 'observacoes') return router.push('/servicos?aba=observacoes');
              if (key === 'relatorio' && aba !== key) atualizarRelatorio();
              if (key === 'catalogo' || key === 'vendidos' || key === 'relatorio') setAba(key);
            }}
          />
        }>
        {aba !== 'relatorio' && (
          <div className="relative flex-1 min-w-[200px] sm:max-w-md">
            <BarraBusca valor={buscaPac} onChange={setBuscaPac}
              placeholder={aba === 'catalogo' ? 'Buscar pacote ou serviço' : 'Buscar por cliente ou pacote'}/>
          </div>
        )}
        {podeGerenciarCatalogo && <div className="ml-auto"><BotaoCriar rotulo="Novo pacote" onClick={() => setModalPacote('novo')}/></div>}
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="flex items-center gap-3 rounded-[10px] px-4 py-3 mb-4" style={{ background: 'var(--color-rose-soft)', border: '1px solid var(--color-border)' }}>
          <p className="flex-1 min-w-0 text-[13.5px] font-medium" style={{ color: 'var(--color-rose)' }}>{erroCarga}</p>
          <button onClick={recarregar} className="text-[13px] font-semibold hover:underline whitespace-nowrap flex-shrink-0" style={{ color: 'var(--color-rose)' }}>Tentar de novo</button>
        </div>
      )}

      {/* Vendas do mês numa linha (os cartões de números saíram) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4">
        <SeletorMes rotulo={rotuloMesAno(mesPac)} onAnterior={() => setMesPac(m => somarMeses(m, -1))} onSeguinte={() => setMesPac(m => somarMeses(m, 1))}/>
        {loading ? <Sk className="h-4 w-56"/> : (
          <p className="text-[13px] text-text-3">
            Vendas realizadas no mês:{' '}
            <span className="font-semibold text-text tabular-nums">{stat(vendasDoMes ? vendasDoMes.length : null)}</span>
            {' · '}
            <span className="font-semibold text-text tabular-nums"><Secret>{valorVendasMes == null ? '—' : formatarMoeda(valorVendasMes)}</Secret></span>
            {vencem15 != null && vencem15 > 0 && (
              <span style={{ color: 'var(--color-rose)' }}>{` · ${vencem15} ${vencem15 === 1 ? 'vence' : 'vencem'} em 15 dias`}</span>
            )}
          </p>
        )}
      </div>


      {/* ══════════ TAB: CATÁLOGO ══════════ */}
      {aba === 'catalogo' && (
        loading ? (
          <div className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="flex items-center gap-4 px-4 py-3.5"><Sk className="h-4 w-44"/><Sk className="h-3.5 w-24 ml-auto"/></div>
            ))}
          </div>
        ) : !pacotes ? null : pacotes.length === 0 ? (
          <div className={`${PAINEL} text-center py-14`}>
            <p className="text-text-3 text-[13.5px]">Nenhum pacote criado ainda.</p>
            {podeGerenciarCatalogo && (
              <button onClick={() => setModalPacote('novo')}
                className="mt-3 text-[13.5px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
                + Criar primeiro pacote
              </button>
            )}
          </div>
        ) : (<>
          <div role="tablist" aria-label="Tipo" className="flex gap-1.5 mb-3 overflow-x-auto">
            {([['todos', 'Todos'], ['pacote', 'Pacotes'], ['combo', 'Combos']] as const).map(([k, l]) => chipTipo(k, l))}
          </div>
          {pacotesVisiveis.length === 0 ? (
            <p className="text-center py-12 text-[13.5px] text-text-3">
              {buscaPac.trim() ? `Nenhum pacote encontrado para “${buscaPac.trim()}”.` : tipoCat === 'combo' ? 'Nenhum combo cadastrado.' : 'Nenhum pacote com sessões cadastrado.'}
            </p>
          ) : (<>
          {/* Celular/PWA: uma linha por pacote; tocar abre as ações */}
          <div className={`lg:hidden ${PAINEL} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
            {pacotesVisiveis.map(p => {
              const total = totalSessoes(p.servicos);
              const aberto = abertoId === p.id;
              return (
                <div key={p.id}>
                  <button type="button" onClick={() => setAbertoId(aberto ? null : p.id)} aria-expanded={aberto}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left ${!p.ativo ? 'opacity-60' : ''}`}>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13.5px] font-semibold text-text break-words">{p.nome}{!p.ativo ? ' · Inativo' : ''}</span>
                      <span className="block text-[12px] text-text-3 break-words">
                        {!p.controla_sessoes ? 'Combo' : total == null ? 'Sessões ilimitadas' : `${total} sessões`} · {rotuloValidade(p.validade_dias)}
                      </span>
                    </span>
                    <span className="text-[13.5px] font-semibold text-text tabular-nums whitespace-nowrap">{fmtBRL(p.preco)}</span>
                    <ChevronDown size={15} className="text-text-4 flex-shrink-0 transition-transform" style={{ transform: aberto ? 'rotate(180deg)' : undefined }}/>
                  </button>
                  {aberto && (
                    <div className="px-4 pb-3 flex flex-col gap-2">
                      {p.servicos.length > 0 && (
                        <p className="text-[12px] text-text-3">{p.servicos.map(s => `${s.nome} ${s.quantidade ?? '∞'}×`).join(' · ')}</p>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        {podeVender && (
                          <button onClick={() => p.ativo && p.servicos.length > 0 && setModalVender(p)} disabled={!p.ativo || p.servicos.length === 0}
                            className="h-10 rounded-lg text-on-solid text-[13px] font-medium disabled:opacity-40 col-span-2" style={{ background: 'var(--color-primary)' }}>
                            {p.servicos.length === 0 ? 'Sem serviços' : 'Vender'}
                          </button>
                        )}
                        {podeGerenciarCatalogo && (<>
                          <button onClick={() => setModalPacote(p)} className="h-10 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2">Editar</button>
                          <button onClick={() => toggleAtivo(p)} className="h-10 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2">{p.ativo ? 'Desativar' : 'Reativar'}</button>
                          <button onClick={() => pedirExclusao(p)} className="h-10 rounded-lg border border-border bg-surface text-[13px] font-medium col-span-2" style={{ color: 'var(--color-rose)' }}>Excluir</button>
                        </>)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className={`hidden lg:block ${PAINEL} overflow-y-hidden overflow-x-auto`}>
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Pacote</th>
                  <th className="hidden xl:table-cell px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Serviços</th>
                  <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Sessões</th>
                  <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Validade</th>
                  <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Preço</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-soft)]">
                {pacotesVisiveis.map(p => {
                  const total = totalSessoes(p.servicos);
                  return (
                    <tr key={p.id} onClick={podeGerenciarCatalogo ? () => setModalPacote(p) : undefined}
                      title={podeGerenciarCatalogo ? 'Editar pacote' : undefined}
                      className={`${podeGerenciarCatalogo ? 'cursor-pointer hover:bg-[var(--color-bg)]' : ''} transition-colors ${!p.ativo ? 'opacity-60' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="max-w-[220px]">
                        <div className="flex items-center gap-2 min-w-0">
                          {podeGerenciarCatalogo ? <button type="button" className="text-left text-[13.5px] font-semibold text-text break-words" aria-label={`Editar pacote ${p.nome}`}>{p.nome}</button> : <span className="text-[13.5px] font-semibold text-text break-words">{p.nome}</span>}
                          {!p.ativo && <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] bg-bg text-text-3">Inativo</span>}
                        </div>
                        {p.servicos.length > 0 && (
                          <p className="xl:hidden text-[12px] text-text-3 break-words mt-0.5">{p.servicos.map(s => `${s.nome} ${s.quantidade ?? '∞'}×`).join(' · ')}</p>
                        )}
                        </div>
                      </td>
                      <td className="hidden xl:table-cell px-4 py-3 text-[13px] text-text-2"><p className="max-w-[200px] break-words">
                        {p.servicos.length === 0 ? <span className="text-text-4">Nenhum serviço vinculado</span>
                          : p.servicos.map(s => `${s.nome} ${s.quantidade ?? '∞'}×`).join(' · ')}
                      </p></td>
                      <td className="px-4 py-3 text-[13px] text-text-2 whitespace-nowrap">
                        {!p.controla_sessoes ? 'Combo' : total == null ? 'Sessões ilimitadas' : total}
                      </td>
                      <td className="px-4 py-3 text-[13px] text-text-2 whitespace-nowrap">{rotuloValidade(p.validade_dias)}</td>
                      <td className="px-4 py-3 text-right text-[13.5px] font-semibold text-text tabular-nums whitespace-nowrap">{fmtBRL(p.preco)}</td>
                      <td className="px-4 py-2.5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {podeVender && (
                            <button onClick={() => p.ativo && p.servicos.length > 0 && setModalVender(p)} disabled={!p.ativo || p.servicos.length === 0}
                              title={p.servicos.length === 0 ? 'Adicione serviços antes de vender' : ''}
                              className="h-8 px-3 rounded-lg text-on-solid text-[12.5px] font-medium hover:opacity-90 transition disabled:opacity-40"
                              style={{ background: 'var(--color-primary)' }}>
                              Vender
                            </button>
                          )}
                          {podeGerenciarCatalogo && (<>
                            <button onClick={() => toggleAtivo(p)} title={p.ativo ? 'Desativar' : 'Reativar'} aria-label={`${p.ativo ? 'Desativar' : 'Reativar'} ${p.nome}`}
                              className="w-8 h-8 rounded-lg border border-border bg-surface flex items-center justify-center text-text-3 hover:bg-bg hover:text-text-2 transition">
                              <Power size={13}/>
                            </button>
                            <button onClick={() => pedirExclusao(p)} title="Excluir pacote" aria-label={`Excluir ${p.nome}`}
                              className="w-8 h-8 rounded-lg border border-border bg-surface flex items-center justify-center text-text-3 hover:text-[var(--color-rose)] transition">
                              <Trash2 size={13}/>
                            </button>
                          </>)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>)}
        </>)
      )}

      {/* ══════════ TAB: VENDIDOS ══════════ */}
      {aba === 'vendidos' && (
        <div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap mb-4" role="tablist" aria-label="Filtrar pacotes vendidos">
            {([
              { key: 'todos', label: 'Todos' },
              { key: 'ativo', label: 'Ativos' },
              { key: 'concluido', label: 'Concluídos' },
              { key: 'expirado', label: 'Expirados' },
              { key: 'a_cobrar', label: 'A cobrar' },
            ] as { key: FiltroVendidos; label: string }[]).map(f => chip(f.key, f.label))}
          </div>

          {loading ? (
            <div className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="flex items-center gap-4 px-4 py-3.5"><Sk className="h-4 w-40"/><Sk className="h-3.5 w-28"/><Sk className="h-4 w-12 ml-auto"/></div>
              ))}
            </div>
          ) : !vendidos ? null : vendidosFiltrados.length === 0 ? (
            <div className={`${PAINEL} text-center py-14`}>
              <p className="text-[13.5px] text-text-3">
                {buscaPac.trim() ? `Nenhum pacote vendido encontrado para “${buscaPac.trim()}”.` : textoVendidosVazio(filtroStatus)}
              </p>
            </div>
          ) : (<>
            {/* Celular/PWA */}
            <div className={`lg:hidden ${PAINEL} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
              {vendidosFiltrados.map(v => {
                const st = STATUS_CFG[v.statusExibido];
                const aCobrar = estaACobrar(v);
                const aberto = abertoId === v.id;
                return (
                  <div key={v.id}>
                    <button type="button" onClick={() => setAbertoId(aberto ? null : v.id)} aria-expanded={aberto}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-semibold text-text break-words">{v.cliente.nome}</span>
                        <span className="block text-[12px] text-text-3 break-words">{v.pacote.nome} · até {fmtData(v.data_validade)}</span>
                      </span>
                      <span className="text-right flex-shrink-0">
                        <span className="block text-[13.5px] font-semibold text-text tabular-nums">{sessoesTexto(v)}</span>
                        <span className="block text-[11.5px] font-medium" style={{ color: aCobrar ? 'var(--color-rose)' : st.cor }}>
                          {aCobrar ? 'A cobrar' : st.label}
                        </span>
                      </span>
                      <ChevronDown size={15} className="text-text-4 flex-shrink-0 transition-transform" style={{ transform: aberto ? 'rotate(180deg)' : undefined }}/>
                    </button>
                    {aberto && (
                      <div className="px-4 pb-3 flex flex-col gap-2">
                        <p className="text-[12px] text-text-3">
                          {aCobrar ? 'Valor a cobrar' : 'Valor pago'}: <span className="font-semibold text-text">{v.valor_pago != null ? fmtBRL(v.valor_pago) : '—'}</span>
                          {v.pacote.controla_sessoes && ` · ${resumoSaldoPacote(v.pacote.servicos, v.usadas).texto}`}
                        </p>
                        {v.observacao && <p className="text-[12px] text-text-4 italic">&quot;{v.observacao}&quot;</p>}
                        <div className="flex gap-2">{acoesDoVendido(v, false)}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={`hidden lg:block ${PAINEL} overflow-y-hidden overflow-x-auto`}>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Cliente</th>
                    <th className="hidden xl:table-cell px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Pacote</th>
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Sessões</th>
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Válido até</th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-medium text-text-3 whitespace-nowrap">Valor</th>
                    <th className="px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap">Situação</th>
                    <th className="px-4 py-2.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-soft)]">
                  {vendidosFiltrados.map(v => {
                    const st = STATUS_CFG[v.statusExibido];
                    const aCobrar = estaACobrar(v);
                    const pct = v.total != null && v.total > 0 ? Math.min(100, (v.usadas / v.total) * 100) : 0;
                    return (
                      <tr key={v.id}>
                        <td className="px-4 py-3 max-w-[200px]">
                          <p className="text-[13.5px] font-semibold text-text break-words">{v.cliente.nome}</p>
                          <p className="xl:hidden text-[12px] text-text-3 break-words mt-0.5">{v.pacote.nome}</p>
                        </td>
                        <td className="hidden xl:table-cell px-4 py-3 max-w-[180px]">
                          <p className="text-[13px] text-text-2 break-words">{v.pacote.nome}</p>
                          {v.observacao && <p className="text-[12px] text-text-4 italic break-words">&quot;{v.observacao}&quot;</p>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="text-[13px] font-semibold text-text tabular-nums">{sessoesTexto(v)}</span>
                          {v.total != null && v.total > 0 && (
                            <span className="block mt-1 h-1 w-20 rounded-full overflow-hidden" style={{ background: 'var(--color-bg2)' }}>
                              <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-primary)' }}/>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[13px] text-text-2 whitespace-nowrap">{fmtData(v.data_validade)}</td>
                        <td className="px-4 py-3 text-right text-[13px] text-text-2 tabular-nums whitespace-nowrap">{v.valor_pago != null ? fmtBRL(v.valor_pago) : '—'}</td>
                        <td className="px-4 py-3 text-[13px] whitespace-nowrap">
                          {aCobrar && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] mr-1.5" title={MSG_VENDIDO_A_COBRAR}
                              style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>A cobrar</span>
                          )}
                          <span style={{ color: st.cor }}>{st.label}</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">{acoesDoVendido(v, true)}</div>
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

      {/* ══════════ TAB: RELATÓRIO ══════════ */}
      {aba === 'relatorio' && (
        <RelatorioPacotes
          relatorio={relatorio}
          loading={relLoading}
          erro={relErro}
          sessoesRestantes={sessoesRestantes}
          onTentarDeNovo={atualizarRelatorio}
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
