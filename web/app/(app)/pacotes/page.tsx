'use client';

/**
 * @file pacotes/page.tsx
 * Módulo de Pacotes — catálogo, vendidos e relatório de utilização (Paridade Serviços e Pacotes).
 *
 * ## Abas
 * - Catálogo  : cartões (Catalogo), cadastro (PacoteForm) e venda (VenderPacoteModal) dos pacotes
 * - Vendidos  : pacotes das clientes (Vendidos), com as ações na gaveta (VendidoGaveta)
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

import { Suspense, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, Gift, SearchX } from 'lucide-react';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { CampoBusca } from '@/components/CampoBusca';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { ExportButton } from '@/components/ExportButton';
import { usePermissoes } from '@/components/PermissoesProvider';
import { Secret } from '@/components/privacy';
import { SeletorMes } from '@/components/SeletorMes';
import { Sk } from '@/components/Skeleton';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Vazio } from '@/components/Vazio';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { PacoteForm } from '@/components/pacotes/PacoteForm';
import { RelatorioPacotes, type SituacaoVendidos } from '@/components/pacotes/RelatorioPacotes';
import { VenderPacoteModal } from '@/components/pacotes/VenderPacoteModal';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { createClient } from '@/lib/supabase/client';
import { useAtalhos } from '@/lib/useAtalhos';
import { filtrarPorBusca } from '@shared/busca';
import { mensagemErroBanco } from '@shared/erros';
import { definicaoPacotesCatalogo, definicaoPacotesVendidos, definicaoPacotesUtilizacao } from '@shared/exportacao/pacotes';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { formatarMoeda } from '@shared/moeda';
import {
  carregarCatalogoPacotes, carregarPacotesVendidos, carregarRelatorioUtilizacao, marcarComboUtilizado, pacotesDaMesmaVenda,
  tem096 as detectar096, type PacoteCatalogo, type PacoteVendido, type RelatorioUtilizacao,
} from '@shared/pacotes-consultas';
import { excluirPacoteCliente, excluirVendaPacotes, MSG_VENDA_VARIOS_PACOTES, ErroPacote, SemMigration096 } from '@shared/pacotes-venda';
import {
  podeExcluirPacoteVendido, filtrarVendidos, rotuloStatusVendido, estaACobrar,
  textoExcluirVendido, MSG_SESSOES_USADAS, MSG_EXCLUSAO_SEM_096, TITULO_EXCLUIR_VENDIDO, type FiltroVendidos,
  textoVendidosVazio,
} from '@shared/pacotes';
import { hojeBRT, somarMeses, somarDias, rotuloMesAno } from '@shared/periodos';
import { acoesPacoteVendido } from '@shared/permissoes';
import { Catalogo } from './Catalogo';
import PacotesLoading from './loading';
import { PacotesSkeleton } from './PacotesSkeleton';
import { Vendidos } from './Vendidos';
import { VendidoGaveta } from './VendidoGaveta';
import { enriquecer, type Servico, type Vendido } from './tipos';

const supabase = createClient();

type TipoCatalogo = 'todos' | 'pacote' | 'combo' | 'inativo';

const FILTROS_VENDIDOS: { key: FiltroVendidos; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'ativo', label: 'Ativos' },
  { key: 'concluido', label: 'Concluídos' },
  { key: 'expirado', label: 'Expirados' },
  { key: 'a_cobrar', label: 'A cobrar' },
];

const doTipo = (p: PacoteCatalogo, t: TipoCatalogo) =>
  t === 'todos' || (t === 'inativo' ? !p.ativo : t === 'combo' ? !p.controla_sessoes : p.controla_sessoes);

const msgErro = (e: unknown, acao: string) =>
  e instanceof ErroPacote ? e.message : mensagemErroBanco(e as { code?: string; message?: string }, acao);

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
  // Catálogo: Todos, só pacotes (controlam sessões), só combos ou os que saíram da venda.
  const [tipoCat, setTipoCat] = useState<TipoCatalogo>('todos');
  /** Pacote vendido aberto na gaveta. */
  const [aberto, setAberto] = useState<Vendido | null>(null);
  const campoBusca = useRef<HTMLInputElement>(null);

  // Modais
  const [modalPacote,  setModalPacote]  = useState<PacoteCatalogo | 'novo' | null>(null);
  const [modalVender,  setModalVender]  = useState<PacoteCatalogo | null>(null);
  const [confirmExcluir, setConfirmExcluir] = useState<PacoteCatalogo | null>(null);
  const [confirmExcluirVenda, setConfirmExcluirVenda] = useState<Vendido | null>(null);
  // Erro da exclusão da venda inteira: fica no modal (não fecha) para a pessoa ler.
  const [erroExcluirVenda, setErroExcluirVenda] = useState('');
  const [excluindo,      setExcluindo]      = useState(false);
  const [marcando,       setMarcando]       = useState<string | null>(null);

  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  const contaAvisos = useRef(0);
  const avisar = (texto: string, extra?: Partial<AvisoDeTela>) => setAviso({ chave: ++contaAvisos.current, texto, ...extra });

  // ── Cargas (contador de requisição: resposta antiga nunca sobrescreve a nova)
  const carregar = useCallback(async (empId: string, manterLista = false) => {
    const req = ++reqRef.current;
    if (!manterLista) setLoading(true);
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
    return () => { ativo = false; reqRef.current += 1; };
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

  /** Depois de uma mudança: atualiza por baixo, sem trocar a lista por esqueletos. */
  function recarregar(manterLista = true) {
    if (!empresaId) return;
    void carregar(empresaId, manterLista);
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
  async function toggleAtivo(p: PacoteCatalogo, desfazendo = false) {
    if (!empresaId) return;
    const { data: alterados, error } = await supabase.from('pacotes').update({ ativo: !p.ativo })
      .eq('id', p.id).eq('empresa_id', empresaId).select('id');
    if (error || !alterados || alterados.length === 0) {
      avisar(mensagemErroBanco(error ?? { code: '42501' }, 'alterar o pacote'), { erro: true });
      return;
    }
    if (desfazendo) setAviso(null);
    else avisar(`Pacote "${p.nome}" ${p.ativo ? 'desativado' : 'de volta à venda'}.`, { desfazer: () => void toggleAtivo({ ...p, ativo: !p.ativo }, true) });
    recarregar();
  }

  function pedirExclusao(p: PacoteCatalogo) {
    if (!vendidos) { avisar('Não foi possível conferir se o pacote já foi vendido. Recarregue a tela.', { erro: true }); return; }
    if (vendidos.some(v => v.pacote.id === p.id)) { avisar('Pacote já foi vendido — desative em vez de excluir.', { erro: true }); return; }
    setConfirmExcluir(p);
  }
  async function excluirPacote() {
    if (!empresaId || !confirmExcluir) return;
    setExcluindo(true);
    const { data: apagados, error } = await supabase.from('pacotes')
      .delete().eq('id', confirmExcluir.id).eq('empresa_id', empresaId).select('id');
    setExcluindo(false);
    setConfirmExcluir(null);
    if (error || !apagados || apagados.length === 0) { avisar(mensagemErroBanco(error ?? { code: '42501' }, 'excluir o pacote'), { erro: true }); return; }
    avisar('Pacote excluído.');
    recarregar();
  }

  // ── Excluir pacote vendido: pela função (096), que acerta a venda ligada; sem ela, o caminho antigo.
  function pedirExclusaoVenda(v: Vendido) {
    if (v.usadas > 0) { avisar(MSG_SESSOES_USADAS, { erro: true }); return; }
    if (tem096 === false) { avisar(MSG_EXCLUSAO_SEM_096, { erro: true }); return; }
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
      avisar('Venda excluída.');
      setConfirmExcluirVenda(null);
      setAberto(null);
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
      avisar('Pacote vendido excluído.');
      setAberto(null);
      recarregar();
    } catch (e) {
      avisar(msgErro(e, 'excluir o pacote vendido'), { erro: true });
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
    if (falha) { avisar(falha, { erro: true }); return; }
    avisar('Combo marcado como utilizado.');
    recarregar();
  }

  /** A gaveta acompanha a lista depois de cada recarga. */
  const vendidoAberto = aberto && (vendidos?.find(v => v.id === aberto.id) ?? aberto);
  const vendasPorPacote = useMemo(() => {
    if (!vendidos) return null;
    const m = new Map<string, number>();
    for (const v of vendidos) m.set(v.pacote.id, (m.get(v.pacote.id) ?? 0) + 1);
    return m;
  }, [vendidos]);
  const situacao: SituacaoVendidos[] | null = vendidos && ([
    { filtro: 'ativo', label: 'Ativos', tom: 'verde' },
    { filtro: 'concluido', label: 'Concluídos', tom: 'marca' },
    { filtro: 'expirado', label: 'Expirados', tom: 'rosa' },
  ] as const).map(f => ({ ...f, n: filtrarVendidos(vendidos, f.filtro).length }));

  const termo = buscaPac.trim();
  const filtrosCatalogo: { key: TipoCatalogo; label: string }[] = [
    { key: 'todos', label: 'Todos' }, { key: 'pacote', label: 'Pacotes' }, { key: 'combo', label: 'Combos' },
    ...(pacotes?.some(p => !p.ativo) || tipoCat === 'inativo' ? [{ key: 'inativo' as const, label: 'Inativos' }] : []),
  ];

  useAtalhos({
    '/': aba !== 'relatorio' && (() => campoBusca.current?.focus()),
    n: podeGerenciarCatalogo && !!empresaId && (() => setModalPacote('novo')),
  });

  // ── Render
  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e)}>
      {/* Exportar no canto; busca e "Novo pacote" na linha 2 (padrão do dono, 2026-12). */}
      <CabecalhoTela titulo="Serviços e pacotes"
        apoio={loading || erroCarga ? undefined : `${stat(totalAtivos)} ${totalAtivos === 1 ? 'pacote' : 'pacotes'} à venda, ${stat(emAndamento)} em andamento`}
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
          // Serviços e pacotes numa tela só: "Serviços" e "Observações" voltam para /servicos.
          <SmoothTabs
            variant="underline" aria-label="Serviços e pacotes"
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
          <CampoBusca valor={buscaPac} onChange={setBuscaPac} campoRef={campoBusca}
            rotulo={aba === 'catalogo' ? 'Buscar pacote ou serviço' : 'Buscar por cliente ou pacote'}
            dica={aba === 'catalogo' ? 'Buscar pacote ou serviço' : 'Buscar por cliente ou pacote'}
            aoEnter={() => { if (termo && aba === 'vendidos' && vendidosFiltrados[0]) setAberto(vendidosFiltrados[0]); }}/>
        )}
        {podeGerenciarCatalogo && <div className="ml-auto"><BotaoCriar rotulo="Novo pacote" onClick={() => setModalPacote('novo')}/></div>}
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/><p>{erroCarga}</p>
          <button type="button" className="cmd-botao" onClick={() => recarregar(false)}>Tentar de novo</button>
        </div>
      )}

      {/* Vendas do mês numa linha (padrão do dono, 2026-12) */}
      <div className="pac-mes">
        <SeletorMes rotulo={rotuloMesAno(mesPac)} onAnterior={() => setMesPac(m => somarMeses(m, -1))} onSeguinte={() => setMesPac(m => somarMeses(m, 1))}/>
        {loading ? <Sk className="h-4 w-56"/> : (
          <p>
            Vendas realizadas no mês:{' '}
            <b>{stat(vendasDoMes ? vendasDoMes.length : null)}</b>{' · '}
            <b><Secret>{valorVendasMes == null ? '—' : formatarMoeda(valorVendasMes)}</Secret></b>
            {vencem15 != null && vencem15 > 0 && <em>{` · ${vencem15} ${vencem15 === 1 ? 'vence' : 'vencem'} em 15 dias`}</em>}
          </p>
        )}
      </div>

      {/* ══════════ TAB: CATÁLOGO ══════════ */}
      {aba === 'catalogo' && (
        loading ? (
          <PacotesSkeleton/>
        ) : !pacotes ? null : pacotes.length === 0 ? (
          <section className="pc-painel">
            <Vazio icone={Gift} titulo="Nenhum pacote criado ainda" acao={podeGerenciarCatalogo && (
              <button type="button" className="cmd-botao cheio" onClick={() => setModalPacote('novo')}>Criar primeiro pacote</button>
            )}>Junte sessões ou serviços num preço só para a cliente voltar.</Vazio>
          </section>
        ) : (<>
          <div className="pc-filtros cat-filtros" role="group" aria-label="Tipo de pacote">
            {filtrosCatalogo.map(f => (
              <button key={f.key} type="button" aria-pressed={tipoCat === f.key} onClick={() => setTipoCat(f.key)}>{f.label}<small>{pacotes.filter(p => doTipo(p, f.key)).length}</small></button>
            ))}
          </div>
          {pacotesVisiveis.length === 0 ? (
            <section className="pc-painel">
              <Vazio icone={termo ? SearchX : Gift} titulo={termo ? `Nenhum pacote encontrado para “${termo}”` : tipoCat === 'combo' ? 'Nenhum combo cadastrado' : tipoCat === 'inativo' ? 'Nenhum pacote inativo' : 'Nenhum pacote com sessões cadastrado'}
                acao={termo && tipoCat !== 'todos' && <button type="button" className="cmd-botao" onClick={() => setTipoCat('todos')}>Buscar em todos</button>}/>
            </section>
          ) : (
            <Catalogo pacotes={pacotesVisiveis} servicos={servicos} vendas={vendasPorPacote} podeGerenciar={podeGerenciarCatalogo} podeVender={podeVender}
              onEditar={setModalPacote} onVender={setModalVender} onAlternar={p => void toggleAtivo(p)} onExcluir={pedirExclusao}
              onCriar={podeGerenciarCatalogo && !termo && tipoCat === 'todos' ? () => setModalPacote('novo') : undefined}/>
          )}
        </>)
      )}

      {/* ══════════ TAB: VENDIDOS ══════════ */}
      {aba === 'vendidos' && (<>
        <div className="pc-filtros cat-filtros" role="group" aria-label="Filtrar pacotes vendidos">
          {FILTROS_VENDIDOS.map(f => (
            <button key={f.key} type="button" aria-pressed={filtroStatus === f.key} onClick={() => setFiltroStatus(f.key)}>{f.label}<small>{conta(f.key)}</small></button>
          ))}
        </div>
        {loading ? (
          <div className="pc-painel" role="status" aria-label="Carregando os pacotes vendidos">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="pc-linha"><Sk className="h-10 w-10 rounded-full"/><Sk className="h-4 w-40"/><Sk className="h-3.5 w-28"/><Sk className="h-4 w-12 ml-auto"/></div>
            ))}
          </div>
        ) : !vendidos ? null : vendidosFiltrados.length === 0 ? (
          <section className="pc-painel">
            <Vazio icone={termo ? SearchX : Gift} titulo={termo ? `Nenhum pacote vendido encontrado para “${termo}”` : textoVendidosVazio(filtroStatus)}
              acao={filtroStatus !== 'todos' && <button type="button" className="cmd-botao" onClick={() => setFiltroStatus('todos')}>Ver todos</button>}/>
          </section>
        ) : <Vendidos vendidos={vendidosFiltrados} onAbrir={setAberto}/>}
      </>)}

      {/* ══════════ TAB: RELATÓRIO ══════════ */}
      {aba === 'relatorio' && (
        <RelatorioPacotes
          relatorio={relatorio}
          loading={relLoading}
          erro={relErro}
          sessoesRestantes={sessoesRestantes}
          situacao={situacao}
          onVer={f => { setBuscaPac(''); setFiltroStatus(f); setAba('vendidos'); }}
          onTentarDeNovo={atualizarRelatorio}
        />
      )}

      {/* ── Gavetas e confirmações ── */}
      {modalPacote !== null && empresaId && (
        <PacoteForm
          pacote={modalPacote === 'novo' ? null : modalPacote}
          jaVendido={modalPacote !== 'novo' && !!vendidos && vendidos.some(v => v.pacote.id === modalPacote.id)}
          vendidosIndisponivel={!vendidos}
          servicos={servicos}
          empresaId={empresaId}
          onClose={() => setModalPacote(null)}
          onSalvo={() => { avisar(modalPacote === 'novo' ? 'Pacote criado.' : 'Pacote atualizado.'); setModalPacote(null); recarregar(); }}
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
            if (r.aviso) avisar(r.aviso, { erro: true });
          }}
        />
      )}

      {vendidoAberto && empresaId && (
        <VendidoGaveta key={vendidoAberto.id} v={vendidoAberto} empresaId={empresaId} acoes={acoesVendido} marcando={marcando === vendidoAberto.id}
          onMarcarCombo={() => marcarCombo(vendidoAberto.id)} onExcluir={() => pedirExclusaoVenda(vendidoAberto)} onMudou={recarregar} onClose={() => setAberto(null)}/>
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

      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
