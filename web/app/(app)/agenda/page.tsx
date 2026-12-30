'use client';

/**
 * @file agenda/page.tsx
 * Agenda do dia, da semana e do mês, com busca, atalhos de teclado e troca de horário na própria grade.
 *
 * ## Componentes internos
 * - `AgCard`        — card de agendamento com dropdown de status (lista do Mês)
 * - `NovoAgModal`   — modal de criação/edição de agendamento
 * - `ListaDia`      — lista de agendamentos (e bloqueios) do dia selecionado
 * - `TimelineView`  — grade por hora; em "Todas as profissionais", uma coluna por profissional
 *
 * ## Arquivos ao lado
 * - `atendimento.ts`     — tipos, situação, cor e textos do atendimento
 * - `visoes.ts`          — regras puras: janela do dia, posições, horários livres, filtro "todas", semana/mês
 * - `useMover.tsx`       — trocar horário, dia ou profissional (arrastar ou Shift + setas) e desfazer
 * - `arrastar.ts`        — gesto de arrastar e o "+ hora" sob o mouse
 * - `CartaoDia.tsx`      — atendimento na grade do Dia
 * - `FaixaSemana.tsx`    — os sete dias com a barra de ocupação
 * - `AchadosAgenda.tsx`  — busca na agenda inteira
 * - `MesView.tsx`        — calendário mensal (atendimentos e bloqueios por dia)
 * - `SemanaView.tsx`     — semana em colunas por dia, uma faixa por profissional
 * - `SeletorProfissionais.tsx` — lista com checkboxes de quais profissionais ver
 * - `BloqueiosDoDia.tsx` — bloqueios do dia como itens na visão Mês
 *
 * ## Otimistic UI
 * Mudanças de status são aplicadas na UI antes da confirmação do banco.
 * Se o banco retornar erro, o estado é revertido e um alert é exibido.
 *
 * ## Busca de dados
 * - `fetchDia()`: busca agendamentos do dia selecionado (dispara a cada mudança de data)
 * - `fetchMes()`: busca os horários de cada dia para o calendário mensal (só quando view = 'mes')
 */

import { SkGradeAgenda } from './loading';
import { EntradaData } from '@/components/EntradaData';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Suspense, useState, useEffect, useEffectEvent, useCallback, useMemo, useRef } from 'react';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { useAgora } from '@/lib/useAgora';
import { useTelaEstreita } from '@/lib/useTelaEstreita';
import { movimentoReduzido } from '@/lib/aparelho';
import { Retrato } from '@/components/Retrato';
import { createPortal } from 'react-dom';
import {
  format, addDays, addMonths, subMonths,
  isSameDay, isSameMonth, addMinutes, parseISO,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  ArrowUp, Plus, Clock, User, X,
  CalendarPlus, AlertTriangle, Pencil, Star, Ban, Trash2, UserPlus, Check,
} from 'lucide-react';
import { BarraBusca } from '@/components/BarraBusca';
import { PagamentoAdiantadoCampo } from '@/components/PagamentoAdiantadoCampo';
import { ExportButton } from '@/components/ExportButton';
import { definicaoAgenda } from '@shared/exportacao/agenda';
import { buscarTodasPaginas } from '@shared/paginacao';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Sk } from '@/components/Skeleton';
import { SearchSelect } from '@/components/SearchSelect';
import { SemanaView } from './SemanaView';
import { navegarCartoes, useAtalhosAgenda, useDatasAgenda, useHorariosAgenda } from './teclado';
import { useArrastar, useVaga } from './arrastar';
import { useMover, type ControleMover } from './useMover';
import { CartaoDia } from './CartaoDia';
import { FaixaSemana } from './FaixaSemana';
import { AchadosAgenda } from './AchadosAgenda';
import {
  camposDaBusca, categoriasDoAg, corDoAg, infoCategoria, linhasDoAg, nomesServicosDoAg, STATUS, STATUS_COR, type Ag, type Bloqueio,
} from './atendimento';
import { SeletorPeriodo } from '@/components/SeletorPeriodo';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { ModalTeclado } from '@/components/ModalTeclado';
import { SeletorProfissionais } from './SeletorProfissionais';
import { marcaDaObservacao, ObservacoesDoHorario } from '@/components/observacoes/LeituraObservacao';
import { useModelosObs, useObservacoes } from '@/components/observacoes/useObservacoes';
import { maskPhone } from '@/lib/masks';
import { avancarComEnter } from '@/lib/formNav';
import type { CategoriaCustom } from '@shared/categorias';
import { buildTaxaReservaInsert, validarPagamentoAdiantado } from '@shared/taxa-reserva';
import { buildCreditoSaldoInsert, validadePadrao, MSG_VALIDADE_INVALIDA } from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, carregarValidadePadraoEmpresa, lancarCredito } from '@shared/saldo-cliente-consultas';
import {
  linhasIniciaisEdicao, montarAgendamento, instanteNoPassado, msgConflito, msgBloqueio,
  valorDigitadoValido, MSG_HORARIO_PASSADO, MSG_CONCLUIDO_COM_COMANDA, janelaDoDia, horariosDoDia, instanteBRT,
  statusPermitidos, precisaConfirmarStatus, MSG_REABRIR, type StatusAg,
} from '@shared/agenda';
import {
  TODAS, dataDoDia, filtroInicialAgenda, type FiltroProfissional, bloqueiosDaProfissional, colunasComExtras, horasDaJanela, itensDaJanela,
  intervalosDaVespera, daSelecao, filtroDaSelecao, type SelecaoProfissionais,
} from '@shared/agenda-grade';
import { parseValorBR } from '@shared/comanda-fechamento';
import { avisoTaxaPagaAoExcluir, carregarAtendimentosNoPeriodo, type AtendimentoNoPeriodo, carregarContinuacoesDaVespera, carregarPreferenciaAgenda, salvarAvaliacao } from '@shared/agenda-consultas';
import { carregarConfigTaxas, colunaCobrarTaxaExiste, perguntaTaxaCancelamento, valorTaxaReservaSugerida } from '@shared/taxas-atendimento';
import { PerguntaTaxaCancelamentoModal } from '@/components/PerguntaTaxaCancelamentoModal';
import { podeExcluirAgendamento, motivoExclusaoBloqueada, podeMexerNoAgendamento } from '@shared/agendamentos';
import { mensagemErroBanco } from '@shared/erros';
import { erroTelefoneCliente } from '@shared/clientes';
import { novoUuid } from '@shared/uuid';
import {
  MOTIVOS_BLOQUEIO, motivoBloqueioLabel, podeSelecionarEscopoGeral,
  montarInsertBloqueio, bloqueioEmConflito, bloqueioNoInstante,
  formDoBloqueio, montarUpdateBloqueio, periodoDoFormBloqueio, podeEditarBloqueio, MSG_BLOQUEIO_NAO_EDITADO,
  type EscopoBloqueio, type FormBloqueio,
} from '@shared/bloqueios';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { usePermissoes } from '@/components/PermissoesProvider';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { DIAS_SEMANA_ABREV, chaveDiaBRT, chaveDiaExibido, hojeBRT, horaBRT, instanteMs, limitesDias, rotuloDataHoraBRT } from '@shared/periodos';
import {
  calcularPacotesAtivosCliente, pacotesDoAtendimento, pacoteCobreAtendimento, AVISO_PACOTE_PARCIAL, AVISO_PACOTE_FORA_DA_DATA,
  MOTIVO_SALVAR_PACOTE_PARCIAL, type PacoteClienteOpt,
} from '@shared/pacotes';
import { carregarCandidatosVinculo } from '@shared/pacotes-consultas';
import { VenderPacoteModal } from '@/components/pacotes/VenderPacoteModal';
import { avisoVendaPacoteAgenda, type ResultadoVendaPacote } from '@shared/pacotes-venda';
import {
  TL_HOUR_H, alturaDaJanela, faixaDoBloqueioNoDia, bloqueiosDoDia, bloqueiosVisiveis, buscarPaginas,
  diasComBloqueio, filtroEfetivo, gradeDoMes, horaDoClique, horariosLivres,
  posicaoNaTimeline, semanaDoDia, topoAgora,
} from './visoes';
import { MesView, type AgDoMes } from './MesView';
import { BloqueiosDoDia } from './BloqueiosDoDia';
import { DetalheAtendimento, ClientesAgendadasFaixa, useDetalheComanda } from './DetalheAtendimento';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { carregarResumoAgendadas, limitesSemanaDe, type ResumoAgendadas } from '@shared/clientes-agendadas';
import { casaBusca, filtrarPorBusca } from '@shared/busca';
import { SucessoCheck } from '@/components/SucessoCheck';
import { pontoNoTema } from '@/lib/cores';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

/** Contrato das projeções paginadas da Agenda antes de chamar a rotina de paginação. */
type Pagina<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

type ReservaEmpresa = {
  taxa_reserva_ativa: boolean; taxa_reserva_modo: 'percentual' | 'fixo'; taxa_reserva_valor: number;
  saldo_expira_ativo: boolean; saldo_validade_dias: number | null;
};
type NomeRelacionado = { nome: string } | { nome: string }[] | null;
type ConflitoConsulta = {
  data_hora_inicio: string; data_hora_fim: string; cliente: NomeRelacionado; servico: NomeRelacionado;
};
type PacoteCatalogoOpt = { id: string; nome: string; preco: number; validade_dias: number | null; servicos: { servico_id: string }[] };
type ClienteOpt = { id: string; nome: string; telefone?: string };
type Servico    = { id: string; nome: string; preco: number; duracao_minutos: number };
type BloqueioPendente = {
  id: string;
  profissional_id: string | null;
  criado_por: string | null;
  autorNome: string;
  titulo: string;
  motivo: string | null;
  data_inicio: string;
  data_fim: string;
};

type MetodoPagTaxa = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'cortesia';
/** Formas de pagamento da taxa de reserva quando marcada como já cobrada — mesmas 5 opções de `pagamentos.metodo` usadas no checkout da comanda. */
const METODOS_TAXA: { key: MetodoPagTaxa; label: string }[] = [
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'pix',      label: 'Pix' },
  { key: 'credito',  label: 'Crédito' },
  { key: 'debito',   label: 'Débito' },
  { key: 'cortesia', label: 'Cortesia' },
];

/** As relações singulares podem vir como objeto ou lista, conforme o cliente PostgREST. */
function relacionado<T>(valor: T | T[] | null | undefined): T | null {
  return Array.isArray(valor) ? valor[0] ?? null : valor ?? null;
}

type PessoaAgenda = { id: string; nome: string; foto_url?: string | null };
function pessoasDaAgenda(membros: { user: PessoaAgenda | PessoaAgenda[] | null }[]): PessoaAgenda[] {
  return membros.flatMap(m => {
    const pessoa = relacionado(m.user);
    return pessoa?.id && pessoa.nome ? [pessoa] : [];
  });
}
/** Data curta de uma sessão de pacote; nunca lança em data inválida. */
function fmtSessaoData(iso: string | null): string {
  if (!iso) return '—';
  const d = parseISO(iso);
  return isNaN(d.getTime()) ? '—' : format(d, 'dd/MM/yy');
}

// ── Card de agendamento ───────────────────────────────────────

function AgCard({ ag, onStatus, onEditar: onEditarProp, onDetalhes, somenteLeitura = false, cor }: {
  ag: Ag;
  /** Cor da categoria do serviço (barra à esquerda). */
  cor?: string;
  onStatus: (id: string, s: string) => void;
  onEditar?: (ag: Ag) => void;
  /** Abre o detalhe (contatos, comanda e pagamentos). */
  onDetalhes?: (ag: Ag) => void;
  /**
   * Atendimento de outra profissional sem `agenda.gerenciar_outras`: o banco recusaria editar
   * e mudar status (policy "agendamentos: equipe atualiza"), então o card só mostra.
   */
  somenteLeitura?: boolean;
}) {
  const onEditar = somenteLeitura ? undefined : onEditarProp;
  const [menuAberto, setMenuAberto] = useState(false);
  const botaoStatus = useRef<HTMLButtonElement>(null);
  const inicio = horaBRT(ag.data_hora_inicio);
  const fim    = horaBRT(ag.data_hora_fim);
  const st     = STATUS[ag.status] ?? { label: ag.status, bg: 'bg-bg', text: 'text-text-3' };
  // Regra única com o app: concluído com comanda fechada não oferece nenhum status.
  const opcoesStatus = statusPermitidos(ag.status as StatusAg, !!ag.comanda_id) ?? [];
  const travadoPelaComanda = ag.status === 'concluido' && !!ag.comanda_id;

  function selecionarStatus(s: string) {
    setMenuAberto(false);
    botaoStatus.current?.focus();
    if (s === ag.status) return;
    onStatus(ag.id, s);
  }

  return (
    <>
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '12px 14px' }}
      className="hover:border-[var(--color-ink4)] transition-colors"
      onDoubleClick={() => onEditar?.(ag)}
      title={onEditar ? 'Clique duas vezes para editar' : undefined}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="self-stretch w-[3px] rounded-full flex-shrink-0" style={{ background: cor ?? 'var(--color-border)' }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <p className="font-semibold text-text text-[14px] truncate">{ag.cliente?.nome ?? '—'}</p>
            <div className="flex items-center gap-1 flex-shrink-0">
              {onEditar && (
                <button type="button" aria-label={'Editar agendamento de ' + (ag.cliente?.nome ?? 'cliente')} onClick={() => onEditar(ag)}
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-text-4 hover:text-accent hover:bg-accent/10 transition">
                  <Pencil size={11} strokeWidth={2}/>
                </button>
              )}
              {/* Badge de status — lista suspensa, ou só o texto quando não há mudança possível */}
              {somenteLeitura || opcoesStatus.length === 0 ? (
                <span className={`text-[11.5px] font-semibold px-2 py-0.5 rounded-[5px] ${st.bg} ${st.text}`}
                  title={travadoPelaComanda ? MSG_CONCLUIDO_COM_COMANDA : undefined}>
                  {st.label}
                </span>
              ) : (
                <div className="relative"
                  onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMenuAberto(false); }}
                  onKeyDown={e => {
                    if (menuAberto && e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setMenuAberto(false);
                      botaoStatus.current?.focus();
                    }
                  }}>
                  <button ref={botaoStatus} type="button" aria-expanded={menuAberto} aria-label={'Alterar status, ' + st.label}
                    onClick={() => setMenuAberto(v => !v)}
                    className={`text-[11.5px] font-semibold px-2 py-0.5 rounded-[5px] transition hover:opacity-80 ${st.bg} ${st.text}`}>
                    {st.label} ▾
                  </button>
                  {menuAberto && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setMenuAberto(false)}/>
                      <div className="absolute right-0 top-full mt-1 z-20 bg-surface border border-border rounded-xl shadow-lg py-1 min-w-[130px]">
                        {opcoesStatus.map(key => (
                          <button key={key} onClick={() => selecionarStatus(key)}
                            className={`w-full text-left px-3 py-2 text-xs font-semibold hover:bg-bg transition flex items-center gap-2 ${STATUS_COR[key]}`}>
                            {STATUS[key].label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>{/* /flex gap-1 */}
          </div>{/* /justify-between */}
          <p className="text-text-3 text-[13px] mb-1.5 truncate">
            {nomesServicosDoAg(ag)}
          </p>
          {ag.observacao && (
            <p className="text-xs text-text-4 italic mb-1.5 truncate">{ag.observacao}</p>
          )}
          <div className="flex items-center gap-3 text-xs text-text-3">
            <span className="flex items-center gap-1"><Clock size={11} strokeWidth={2}/>{inicio} a {fim}</span>
            {ag.profissional && <span className="flex items-center gap-1"><User size={10} strokeWidth={2}/>{ag.profissional.nome.split(' ')[0]}</span>}
            <span className="ml-auto font-semibold text-text-2 tabular-nums">{fmtBRL(ag.valor)}</span>
          </div>
          {onDetalhes && (
            <button type="button" onClick={() => onDetalhes(ag)}
              className="mt-2 text-[12.5px] font-semibold text-primary hover:underline">
              Ver detalhes
            </button>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

// ── Modal de novo agendamento ─────────────────────────────────

/** `valor` fica como texto digitado: vazio = preço do serviço; "0" = cortesia (regra de `montarAgendamento`). */
type ServicoLinha = { uid: string; servico_id: string; duracao: number; valor: string };
/**
 * Colunas de um atendimento na agenda. O `*` traz comanda_id, pacote_cliente_id e desconto_rateado
 * (este só com a 090, sem quebrar antes dela): o resumo do dia usa o valor cobrado, igual ao app.
 */
const COLUNAS_AG = `*,
  cliente:clientes!agendamentos_cliente_id_fkey(id,nome,telefone),
  profissional:users!agendamentos_profissional_id_fkey(id,nome),
  servico:servicos(id,nome,duracao_minutos,categoria,categoria_id),
  agendamento_servicos(servico_id,valor,duracao_minutos,ordem,servico:servicos(id,nome,categoria,categoria_id))`;
/** Valor em reais no formato do campo ("150,00"). */
const valorCampo = (n: number) => n.toFixed(2).replace('.', ',');
type ConflitoDet  = { inicio: string; fim: string; cliente: string; servico: string };

function NovoAgModal({
  data, empresaId, onClose, onSalvo, agEditar, base, horaInicial, profIdInicial, meuUserId, onExcluido,
}: {
  data: Date; empresaId: string;
  onClose: () => void; onSalvo: (dia: Date) => void;
  agEditar?: Ag;
  /** Atendimento a repetir: cliente, serviços e profissional já vêm preenchidos. */
  base?: Ag;
  horaInicial?: string;
  profIdInicial?: string;
  meuUserId: string;
  onExcluido: () => void;
}) {
  useScrollLock();
  const { pode } = usePermissoes();
  const podeOutras = pode('agenda.gerenciar_outras');
  const [clientes,      setClientes]      = useState<ClienteOpt[]>([]);
  const [profissionais, setProfissionais] = useState<{ id: string; nome: string }[]>([]);
  const [servicos,      setServicos]      = useState<Servico[]>([]);

  // `dataSel` é o dia do calendário (meia-noite local, igual ao seletor da agenda); o dia e a hora
  // valem em Brasília: o instante é montado por `instanteBRT`, nunca no fuso do navegador.
  const [dataSel,   setDataSel]   = useState(() => agEditar ? new Date(`${chaveDiaBRT(agEditar.data_hora_inicio)}T00:00:00`) : data);
  const [clienteId, setClienteId] = useState(() => (agEditar ?? base)?.cliente?.id ?? '');
  const [profId,    setProfId]    = useState(() => agEditar?.profissional?.id ?? (podeOutras ? (profIdInicial ?? base?.profissional?.id ?? '') : meuUserId));
  const [hora,      setHora]      = useState(() => agEditar ? horaBRT(agEditar.data_hora_inicio) : (horaInicial ?? '09:00'));
  /** Instante (Date) do dia escolhido à hora `hhmm` de Brasília; null com hora incompleta. */
  const inicioDe = (hhmm: string): Date | null =>
    /^\d{2}:\d{2}$/.test(hhmm) ? new Date(instanteBRT(chaveDiaExibido(dataSel), hhmm)) : null;
  const [obs,       setObs]       = useState(() => agEditar?.observacao ?? '');
  const [salvando,  setSalvando]  = useState(false);
  const [erro,      setErro]      = useState('');
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [excluindo,        setExcluindo]        = useState(false);
  const [avisoTaxaExcluir, setAvisoTaxaExcluir] = useState('');

  const podeExcluir = !!agEditar && podeExcluirAgendamento(agEditar.status, pode('agenda.excluir'));
  const motivoBloqueioExcluir = agEditar ? motivoExclusaoBloqueada(agEditar.status) : null;

  async function abrirConfirmExcluir() {
    setAvisoTaxaExcluir('');
    setErro('');
    if (!agEditar) return;
    // Avisa se há taxa paga que sairá do faturamento junto (mesma função do app). Se a consulta
    // falhar, mostra o erro e não abre a confirmação: nunca exclui receita sem conseguir avisar.
    try {
      setAvisoTaxaExcluir(await avisoTaxaPagaAoExcluir(supabase, agEditar.id));
    } catch (e) {
      setErro((e as Error).message);
      return;
    }
    setConfirmarExcluir(true);
  }

  async function excluirAgendamento() {
    if (!agEditar) return;
    setExcluindo(true);
    const { data: apagados, error } = await supabase
      .from('agendamentos')
      .delete()
      .eq('id', agEditar.id)
      .select('id');
    setExcluindo(false);
    setConfirmarExcluir(false);
    if (error) { setErro(mensagemErroBanco(error, 'excluir este agendamento')); return; }
    if (!apagados || apagados.length === 0) {
      setErro('Você não tem permissão para excluir agendamentos.');
      return;
    }
    onExcluido();
  }
  const [sucesso,   setSucesso]   = useState<{ clienteNome: string; profNome: string; servicosNomes: string[]; inicio: Date; fim: Date } | null>(null);
  const [avisoTaxaReserva, setAvisoTaxaReserva] = useState('');

  // Taxa de reserva (configurada pela empresa, pré-preenchida ao escolher o serviço).
  // `aplicarTaxaReserva` é o switch "Cobrar taxa de reserva neste atendimento": nasce ligado
  // (a chave geral da empresa é o padrão) e, desligado, nenhuma linha de `taxas_reserva` é criada.
  const [taxaReservaCfg, setTaxaReservaCfg] = useState<{ ativa: boolean; modo: 'percentual' | 'fixo'; valor: number }>({ ativa: false, modo: 'percentual', valor: 0 });
  const [aplicarTaxaReserva, setAplicarTaxaReserva] = useState(true);
  const [taxaEditadaManual, setTaxaEditadaManual] = useState<string | null>(null);
  const [taxaReservaCobrada, setTaxaReservaCobrada] = useState(false);
  const [taxaReservaMetodo,  setTaxaReservaMetodo]  = useState<MetodoPagTaxa | null>(null);

  // "Cliente pagou adiantado?": valor livre que nasce com o total (tudo pago) e acompanha o total
  // até a pessoa digitar. Grava como taxa de reserva já paga (regra em @shared/taxa-reserva).
  const [pagouAdiantado,   setPagouAdiantado]   = useState(false);
  const [adiantadoEditado, setAdiantadoEditado] = useState<string | null>(null);
  const [metodoAdiantado,  setMetodoAdiantado]  = useState<MetodoPagTaxa | null>(null);
  // Validade do crédito do adiantado (dias; null = não expira): nasce da configuração da empresa.
  const [validadeAdiantado, setValidadeAdiantado] = useState<number | null>(null);
  // Padrão da empresa (undefined = configuração ainda não chegou) e se a pessoa já mexeu na validade.
  const [diasPadraoSaldo, setDiasPadraoSaldo] = useState<number | null | undefined>(undefined);
  const validadeEditadaRef = useRef(false);
  const [saldoLido, setSaldoLido] = useState<{ cliente: string; valor: number }>();
  const saldoCliente = saldoLido?.cliente === clienteId ? saldoLido.valor : 0;

  // Pacote do cliente a consumir neste agendamento (opcional)
  const [pacoteClienteId, setPacoteClienteId] = useState(() => agEditar?.pacote_cliente_id ?? '');

  // Vender um pacote novo do catálogo pelo VenderPacoteModal (venda única, padrão "Cobrar na
  // comanda"). A venda grava na hora (função vender_pacote, sem duplicar na nova tentativa) e o
  // atendimento é vinculado ao pacote vendido (`r.pacoteClienteId`).
  const [pacotesCatalogo, setPacotesCatalogo] = useState<PacoteCatalogoOpt[]>([]);
  const [vendendoPacoteId, setVendendoPacoteId] = useState<string | null>(null);
  // Pacote vendido agora: fica vinculado mesmo fora da lista de elegíveis (ex.: combo).
  const [pacoteVendido, setPacoteVendido] = useState<{ id: string; nome: string; clienteId: string } | null>(null);
  const [avisoPacote, setAvisoPacote] = useState('');
  const [recargaPacotes, setRecargaPacotes] = useState(0);

  // Cadastro rápido de cliente novo, sem sair do modal de agendamento
  const [criandoCliente,      setCriandoCliente]      = useState(false);
  const [novoClienteNome,     setNovoClienteNome]     = useState('');
  const [novoClienteTelefone, setNovoClienteTelefone] = useState('');
  const [salvandoCliente,     setSalvandoCliente]     = useState(false);
  const [erroCliente,         setErroCliente]         = useState('');
  const [clienteCriadoFlash,  setClienteCriadoFlash]  = useState('');

  const [linhas, setLinhas] = useState<ServicoLinha[]>(() => {
    if (agEditar) {
      const salvas = [...(agEditar.agendamento_servicos ?? [])]
        .sort((a, b) => a.ordem - b.ordem)
        .map(s => ({ servico_id: s.servico_id, profissional_id: agEditar.profissional?.id ?? '', valor: s.valor, duracao_min: s.duracao_minutos }));
      // Atendimento antigo (sem linhas em agendamento_servicos) começa com o serviço principal, com a
      // duração REAL do atendimento (igual ao app): editar só a observação não muda o horário de fim.
      const duracaoReal = Math.round((new Date(agEditar.data_hora_fim).getTime() - new Date(agEditar.data_hora_inicio).getTime()) / 60000);
      const duracaoAg = duracaoReal > 0 ? duracaoReal : (agEditar.servico?.duracao_minutos ?? 60);
      const iniciais = linhasIniciaisEdicao(
        { servico_id: agEditar.servico?.id ?? null, profissional_id: agEditar.profissional?.id ?? '', valor: agEditar.valor, duracao_min: duracaoAg },
        salvas,
      );
      if (iniciais.length > 0) {
        return iniciais.map(l => ({ uid: crypto.randomUUID(), servico_id: l.servico_id, duracao: l.duracao_min, valor: valorCampo(l.valor) }));
      }
    }
    // Repetir: mesmos serviços e durações; o valor é o preço de hoje, preenchido quando o catálogo chega.
    const repetidas = base ? linhasDoAg(base) : [];
    if (repetidas.length > 0) return repetidas.map(l => ({ uid: crypto.randomUUID(), servico_id: l.id, duracao: l.minutos, valor: '' }));
    return [{ uid: crypto.randomUUID(), servico_id: '', duracao: 60, valor: '' }];
  });
  // Observação da cliente em cada serviço escolhido (115); o campo de texto vira o recado só deste horário.
  const { disponivel: temObsPorServico } = useModelosObs();
  const nomeDaCliente = clientes.find(c => c.id === clienteId)?.nome ?? (agEditar ?? base)?.cliente?.nome;
  const clienteDaObs = clienteId && nomeDaCliente ? { id: clienteId, nome: nomeDaCliente } : null;
  const servicosEscolhidos = linhas.map(l => l.servico_id).filter(Boolean);

  // Conflito de horário detectado
  const [conflitos,  setConflitos]  = useState<ConflitoDet[]>([]);
  // Bloqueios de agenda do dia selecionado — para impedir agendar em cima.
  const [bloqueiosDia, setBloqueiosDia] = useState<Bloqueio[]>([]);
  const [pendInicio, setPendInicio] = useState<Date | null>(null);
  const [pendFim,    setPendFim]    = useState<Date | null>(null);
  const [msgConflitoAtual, setMsgConflitoAtual] = useState('');
  // Horário passado: pergunta MSG_HORARIO_PASSADO antes de gravar.
  const [perguntaPassado, setPerguntaPassado] = useState<{ inicio: Date; fim: Date } | null>(null);
  // Criação que gravou o agendamento mas falhou nos serviços: a nova tentativa só regrava as linhas
  // guardadas desse id (nunca cria um segundo agendamento, uma segunda taxa nem vende o pacote 2x).
  const [idCriado, setIdCriado] = useState<{ id: string; linhas: ReturnType<typeof montarAgendamento>['linhas']; inicio: Date; fim: Date } | null>(null);
  // Atendimento já fechado na comanda: valor e serviços só mudam pela comanda (igual ao app).
  const edicaoTravada = !!agEditar?.comanda_id;
  // Igual ao app: com o atendimento fechado na comanda ou o agendamento já criado (a nova tentativa
  // só regrava serviços), vender pacote fica desligado — a venda não teria a que se vincular.
  const formTravado = edicaoTravada || !!idCriado;

  const totalDuracao = linhas.reduce((s, l) => s + (l.duracao || 0), 0);
  const precoDe = (id: string) => servicos.find(x => x.id === id)?.preco ?? 0;
  // Total pelas mesmas regras do app: vazio = preço do serviço, "0" = cortesia.
  const montado = montarAgendamento({
    linhas: linhas.filter(l => l.servico_id).map(l => ({
      servico_id: l.servico_id, profissional_id: profId, valor: l.valor, duracao_min: l.duracao || 0, preco: precoDe(l.servico_id),
    })),
    inicioIso: inicioDe(hora)?.toISOString() ?? instanteBRT(chaveDiaExibido(dataSel), '00:00'),
  });
  const valorTotal = montado.valorTotal;
  const totalValor = valorTotal;
  const valoresOk = linhas.filter(l => l.servico_id).every(l => valorDigitadoValido(l.valor));

  // Null indica sugestão automática. Inclusive uma edição para vazio ou zero prevalece sobre o total.
  const taxaReserva = taxaEditadaManual ?? String(valorTaxaReservaSugerida(taxaReservaCfg, valorTotal)).replace('.', ',');
  const valorAdiantado = adiantadoEditado ?? valorCampo(valorTotal);

  useEffect(() => {
    Promise.all([
      // Paginado: o PostgREST corta em 1000 linhas sem avisar (desempate por id para não repetir/pular).
      buscarTodasPaginas<ClienteOpt>((de, ate) => supabase.from('clientes').select('id, nome, telefone')
        .eq('empresa_id', empresaId).eq('ativo', true).order('nome').order('id').range(de, ate))
        .then(data => ({ data })),
      supabase.from('empresa_membros').select('user_id, user:users(id, nome)')
        .eq('empresa_id', empresaId).in('role', ['owner', 'gestor', 'profissional']).eq('ativo', true),
      supabase.from('servicos').select('id, nome, preco, duracao_minutos')
        .eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
      supabase.from('pacotes')
        .select('id, nome, preco, validade_dias, servicos:pacote_servicos(servico_id)')
        .eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
    ]).then(([c, p, s, pac]) => {
      setClientes(c.data ?? []);
      setProfissionais(pessoasDaAgenda(p.data ?? []));
      const catalogo: Servico[] = s.data ?? [];
      setServicos(catalogo);
      if (base) {
        // Serviço que saiu do catálogo não é repetido.
        setLinhas(prev => {
          const validas = prev.flatMap(l => {
            const info = catalogo.find(x => x.id === l.servico_id);
            return info ? [{ ...l, valor: l.valor || valorCampo(info.preco) }] : [];
          });
          return validas.length > 0 ? validas : [{ uid: crypto.randomUUID(), servico_id: '', duracao: 60, valor: '' }];
        });
      }
      setPacotesCatalogo((pac.data ?? []).map((p: PacoteCatalogoOpt) => ({
        id: p.id, nome: p.nome, preco: p.preco, validade_dias: p.validade_dias,
        servicos: p.servicos ?? [],
      })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId]);

  // Recarrega ao trocar a data dentro do modal (o campo de data é editável).
  useEffect(() => {
    const dia = limitesDias(chaveDiaExibido(dataSel), chaveDiaExibido(dataSel));
    let ativo = true;
    supabase
      .from('agenda_bloqueios')
      .select('id, escopo, profissional_id, situacao, motivo, titulo, data_inicio, data_fim, criado_por')
      .eq('empresa_id', empresaId)
      .lt('data_inicio', dia.endIso)
      .gt('data_fim', dia.startIso)
      .then(({ data }: { data: Bloqueio[] | null }) => {
        if (ativo) setBloqueiosDia(data ?? []);
      });
    return () => { ativo = false; };
  }, [empresaId, dataSel]);

  // Atendimentos da profissional no dia, para sugerir os horários livres. Só quando a pessoa enxerga
  // essa agenda: sem isso, um horário ocupado apareceria como livre.
  const veAgendaEscolhida = profId === meuUserId || pode('agenda.ver_equipe');
  const chaveOcupados = profId && veAgendaEscolhida && !agEditar?.comanda_id ? `${profId}|${chaveDiaExibido(dataSel)}` : '';
  const [ocupados, setOcupados] = useState<{ chave: string; ags: Parameters<typeof horariosLivres>[3] } | null>(null);
  // Os horários livres partem de quando o formulário abriu; se passar da hora, o salvar pergunta.
  const [abertoEm] = useState(() => Date.now());
  useEffect(() => {
    if (!chaveOcupados) return;
    const [prof, dia] = chaveOcupados.split('|');
    const { startIso, endIso } = limitesDias(dia, dia);
    let ativo = true;
    void Promise.resolve(supabase.from('agendamentos').select('id, data_hora_inicio, data_hora_fim, status')
      .eq('empresa_id', empresaId).eq('profissional_id', prof)
      .not('status', 'in', '("cancelado","faltou")')
      .lt('data_hora_inicio', endIso).gt('data_hora_fim', startIso))
      .then(({ data, error }) => {
        if (!ativo) return;
        // Sem a resposta do banco não sugere nada: a conferência ao salvar continua valendo.
        setOcupados(error ? null : { chave: chaveOcupados, ags: ((data ?? []) as Pick<Ag, 'id' | 'data_hora_inicio' | 'data_hora_fim' | 'status'>[]).map(a => ({ ...a, profissional: { id: prof } })) });
      });
    return () => { ativo = false; };
  }, [chaveOcupados, empresaId]);

  // Configuração de taxa de reserva da empresa
  useEffect(() => {
    supabase.from('empresas')
      .select('taxa_reserva_ativa, taxa_reserva_modo, taxa_reserva_valor, saldo_expira_ativo, saldo_validade_dias')
      .eq('id', empresaId).single()
      .then(({ data }: { data: ReservaEmpresa | null }) => {
        if (data) {
          setTaxaReservaCfg({
            ativa: data.taxa_reserva_ativa,
            modo: data.taxa_reserva_modo,
            valor: Number(data.taxa_reserva_valor),
          });
          const padrao = validadePadrao({ saldo_expira_ativo: !!data.saldo_expira_ativo, saldo_validade_dias: data.saldo_validade_dias ?? null });
          setDiasPadraoSaldo(padrao);
          if (!validadeEditadaRef.current) setValidadeAdiantado(padrao);
        }
      });
  }, [empresaId]);

  // Saldo que a cliente já tem (aparece junto do "Cliente pagou adiantado?"). Erro → 0, sem quebrar.
  useEffect(() => {
    if (!clienteId) return;
    let ativo = true;
    carregarSaldoDisponivel(supabase, clienteId)
      .catch(() => 0)
      .then(valor => { if (ativo) setSaldoLido({ cliente: clienteId, valor }); });
    return () => { ativo = false; };
  }, [clienteId]);

  // A lista sempre pertence à cliente e ao dia consultados. Enquanto a consulta muda,
  // a tela não oferece os pacotes nem o erro do período anterior.
  const diaForm = chaveDiaExibido(dataSel);
  const consultaPacotes = useMemo(() => ({ empresaId, clienteId, diaForm, recargaPacotes }),
    [empresaId, clienteId, diaForm, recargaPacotes]);
  const [cargaPacotes, setCargaPacotes] = useState<{
    consulta: typeof consultaPacotes; opcoes: PacoteClienteOpt[]; erro: string;
  }>();
  const respostaPacotes = cargaPacotes?.consulta === consultaPacotes ? cargaPacotes : undefined;
  const pacotesCliente = respostaPacotes?.opcoes ?? [];
  const erroPacotes = respostaPacotes?.erro ?? '';

  // Usa as escolhas atuais, inclusive se a pessoa editou os serviços durante a consulta.
  const conferirVinculo = useEffectEvent((opts: PacoteClienteOpt[]) => {
    const vendido = pacoteVendido?.clienteId === clienteId ? pacoteVendido.id : null;
    const mantido = pacoteClienteId === agEditar?.pacote_cliente_id || pacoteClienteId === vendido;
    if (pacoteClienteId && !mantido && !opts.some(o => o.id === pacoteClienteId)) {
      setAvisoPacote(AVISO_PACOTE_FORA_DA_DATA);
    } else {
      conferirCobertura(linhas, opts);
    }
    // A edição e a venda nova preservam o vínculo mesmo fora da lista (ex.: combo).
    setPacoteClienteId(prev => opts.some(o => o.id === prev) || prev === agEditar?.pacote_cliente_id || prev === vendido ? prev : '');
  });

  useEffect(() => {
    const { empresaId, clienteId, diaForm } = consultaPacotes;
    if (!clienteId) return;
    let vivo = true;
    carregarCandidatosVinculo(supabase, empresaId, clienteId)
      .then(rows => {
        if (!vivo) return;
        const opts = calcularPacotesAtivosCliente(rows, diaForm);
        setCargaPacotes({ consulta: consultaPacotes, opcoes: opts, erro: '' });
        conferirVinculo(opts);
      })
      .catch(e => {
        if (!vivo) return;
        // Falha de carga não apaga o vínculo escolhido.
        setCargaPacotes({ consulta: consultaPacotes, opcoes: [], erro: mensagemErroBanco(e, 'carregar os pacotes da cliente') });
      });
    return () => { vivo = false; };
  }, [consultaPacotes]);

  function limparAvisoData() {
    setAvisoPacote(a => a === AVISO_PACOTE_FORA_DA_DATA ? '' : a);
  }

  function escolherCliente(id: string) {
    if (clienteId !== id) limparAvisoData();
    setClienteId(id);
  }

  // A7: o pacote só vale se cobrir TODOS os serviços escolhidos. Sem serviço escolhido ainda, todos
  // aparecem (escolher o pacote preenche os serviços). O pacote já vinculado na edição (e o vendido
  // agora) nunca some nem é desvinculado em silêncio.
  const servicoIdsForm = linhas.map(l => l.servico_id).filter(Boolean);
  const pacoteFixoId = (id: string) => id === (agEditar?.pacote_cliente_id ?? '') || id === pacoteVendido?.id;
  const { elegiveis: pacotesCobrem, temParcial: pacoteTemParcial } =
    servicoIdsForm.length === 0
      ? { elegiveis: pacotesCliente, temParcial: false }
      : pacotesDoAtendimento(pacotesCliente, servicoIdsForm);
  const pacotesOpcoes = pacotesCliente.filter(p => pacotesCobrem.some(c => c.id === p.id) || pacoteFixoId(p.id));

  // Pacote "fixo" (já vinculado na edição ou vendido agora) que deixou de cobrir os serviços: nunca é
  // desvinculado em silêncio — mostra o aviso e bloqueia salvar até remover o pacote ou ajustar os
  // serviços. Fora da lista carregada não dá para saber a cobertura (comportamento anterior).
  const pacoteSelecionado = pacotesCliente.find(x => x.id === pacoteClienteId);
  const pacoteFixoParcial = !!pacoteSelecionado && pacoteFixoId(pacoteSelecionado.id)
    && servicoIdsForm.length > 0 && !pacoteCobreAtendimento(pacoteSelecionado, servicoIdsForm);
  // Um aviso só (igual ao app): pacote fixo parcial > aviso de ação (avisoPacote) > "nenhum cobre tudo".
  const avisoPacoteExibido = pacoteFixoParcial
    ? AVISO_PACOTE_PARCIAL
    : avisoPacote || (pacotesOpcoes.length === 0 && pacoteTemParcial ? AVISO_PACOTE_PARCIAL : '');

  /** Revê apenas vínculos avulsos ao trocar um serviço, removê-lo ou receber a lista de pacotes. */
  function conferirCobertura(novasLinhas: ServicoLinha[], opcoes: PacoteClienteOpt[]) {
    const ids = novasLinhas.map(l => l.servico_id).filter(Boolean);
    const escolhido = opcoes.find(p => p.id === pacoteClienteId);
    const tirar = escolhido && !pacoteFixoId(escolhido.id) && ids.length > 0 && !pacoteCobreAtendimento(escolhido, ids);
    const temOpcao = ids.length === 0 || pacotesDoAtendimento(opcoes, ids).elegiveis.length > 0;
    if (tirar) {
      setPacoteClienteId('');
      setAvisoPacote(temOpcao ? '' : AVISO_PACOTE_PARCIAL);
    } else if (pacoteClienteId || temOpcao) {
      setAvisoPacote(a => a === AVISO_PACOTE_PARCIAL ? '' : a);
    }
  }

  function onServicoChange(uid: string, id: string) {
    const s = servicos.find(x => x.id === id);
    const novas = linhas.map(l =>
      l.uid === uid
        ? { ...l, servico_id: id, duracao: s?.duracao_minutos ?? 60, valor: s ? valorCampo(s.preco) : '' }
        : l
    );
    setLinhas(novas);
    conferirCobertura(novas, pacotesCliente);
  }

  /** Preenche as linhas de serviço com os serviços inclusos num pacote (sem duplicar já adicionados) */
  function preencherServicosDoPacote(servicosPac: { servico_id: string }[]) {
    setLinhas(prev => {
      const jaTem = new Set(prev.map(l => l.servico_id).filter(Boolean));
      const novas = servicosPac
        .filter(s => !jaTem.has(s.servico_id))
        .map(s => {
          const info = servicos.find(x => x.id === s.servico_id);
          return { uid: crypto.randomUUID(), servico_id: s.servico_id, duracao: info?.duracao_minutos ?? 60, valor: info ? valorCampo(info.preco) : '' };
        });
      if (novas.length === 0) return prev;
      const base = prev.filter(l => l.servico_id); // descarta a linha em branco inicial
      return [...base, ...novas];
    });
  }

  function onPacoteClienteChange(id: string) {
    setPacoteClienteId(id);
    if (id) {
      setAvisoPacote(a => a === AVISO_PACOTE_FORA_DA_DATA || a === AVISO_PACOTE_PARCIAL ? '' : a);
      const pac = pacotesCliente.find(p => p.id === id);
      if (pac) preencherServicosDoPacote(pac.servicos);
    }
  }

  /** Escolher um pacote do catálogo abre a venda única (VenderPacoteModal), com "Cobrar na comanda". */
  function onPacoteVenderChange(id: string) {
    if (formTravado) return;
    setAvisoPacote('');
    setVendendoPacoteId(id || null);
  }

  /**
   * Venda gravada: vincula o atendimento ao 1º pacote vendido (`r.pacoteClienteId`), preenche os
   * serviços do pacote e recarrega os elegíveis. Sem a 096 o id não volta: a pessoa escolhe o pacote
   * em "Pacote do cliente" depois da recarga.
   */
  function onPacoteVendido(r: ResultadoVendaPacote) {
    setVendendoPacoteId(null);
    const pac = pacotesCatalogo.find(p => p.id === r.pacoteId);
    if (r.pacoteClienteId) {
      setPacoteVendido({ id: r.pacoteClienteId, nome: pac?.nome ?? 'Pacote', clienteId: r.clienteId });
      setPacoteClienteId(r.pacoteClienteId);
      if (pac) preencherServicosDoPacote(pac.servicos);
    }
    // A venda já está gravada: com "Cobrar na comanda" o pacote fica a cobrar mesmo sem salvar o
    // agendamento (aparece na próxima comanda; pode ser excluído em Pacotes). Texto único (shared).
    setAvisoPacote(avisoVendaPacoteAgenda(r));
    setRecargaPacotes(n => n + 1);
  }

  async function salvarNovoCliente() {
    if (!novoClienteNome.trim()) return;
    const erroTel = erroTelefoneCliente(novoClienteTelefone);
    if (erroTel) { setErroCliente(erroTel); return; }
    setErroCliente('');
    setSalvandoCliente(true);
    const { data, error } = await supabase.from('clientes').insert({
      empresa_id: empresaId,
      nome: novoClienteNome.trim(),
      telefone: novoClienteTelefone.trim(),
    }).select('id, nome, telefone').single();
    setSalvandoCliente(false);
    if (error || !data) { setErroCliente(mensagemErroBanco(error, 'cadastrar cliente')); return; }
    setClientes(prev => [...prev, data as ClienteOpt].sort((a, b) => a.nome.localeCompare(b.nome)));
    escolherCliente(data.id);
    setCriandoCliente(false);
    setNovoClienteNome('');
    setNovoClienteTelefone('');
    setClienteCriadoFlash(data.nome);
    setTimeout(() => setClienteCriadoFlash(''), 2000);
  }

  const listaServicos = useRef<HTMLDivElement>(null);
  function focarServico(indice: number) {
    requestAnimationFrame(() => {
      listaServicos.current?.querySelectorAll<HTMLInputElement>('[role="combobox"]')[indice]?.focus();
    });
  }

  function addLinha() {
    setLinhas(prev => [...prev, { uid: crypto.randomUUID(), servico_id: '', duracao: 60, valor: '' }]);
    focarServico(linhas.length);
  }

  function removeLinha(uid: string) {
    const pos = linhas.findIndex(l => l.uid === uid);
    if (linhas.length < 2) return;
    const novas = linhas.filter(l => l.uid !== uid);
    setLinhas(novas);
    conferirCobertura(novas, pacotesCliente);
    focarServico(Math.min(pos, linhas.length - 2));
  }

  async function executarSalvar(inicio: Date, fim: Date) {
    setSalvando(true);
    const filled = linhas.filter(l => l.servico_id);
    let agId = '';
    let linhasGravar = montado.linhas;

    if (idCriado) {
      // Nova tentativa: o agendamento existe; apaga o que tiver sobrado e regrava só as linhas.
      const { error: errDelLinhas } = await supabase.from('agendamento_servicos').delete().eq('agendamento_id', idCriado.id);
      if (errDelLinhas) {
        setSalvando(false); setErro(mensagemErroBanco(errDelLinhas, 'salvar os serviços do agendamento')); return;
      }
      agId = idCriado.id;
      linhasGravar = idCriado.linhas;
    } else {

    // A venda de pacote já foi gravada pelo VenderPacoteModal (venda única); aqui só o vínculo.
    const pacoteClienteIdFinal = pacoteClienteId || null;

    if (agEditar) {
      const { data: atualizados, error } = await supabase.from('agendamentos').update({
        cliente_id:        clienteId,
        profissional_id:   profId,
        servico_id:        filled[0]?.servico_id ?? null,
        data_hora_inicio:  inicio.toISOString(),
        data_hora_fim:     fim.toISOString(),
        valor:             montado.valorTotal,
        observacao:        obs.trim() || null,
        pacote_cliente_id: pacoteClienteIdFinal,
      }).eq('id', agEditar.id).select('id');
      // 0 linhas sem erro = RLS recusou (agenda de outra profissional sem a permissão). Para aqui,
      // antes de apagar/regravar os serviços — senão os serviços mudavam e o cabeçalho não.
      if (error || !atualizados || atualizados.length === 0) {
        setSalvando(false); setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar este agendamento')); return;
      }
      const { error: errDelLinhas } = await supabase.from('agendamento_servicos').delete().eq('agendamento_id', agEditar.id);
      if (errDelLinhas) {
        setSalvando(false); setErro(mensagemErroBanco(errDelLinhas, 'salvar os serviços do agendamento')); return;
      }
      agId = agEditar.id;
    } else {
      // Id gerado aqui e SEM RETURNING: quem tem "agenda.gerenciar_outras" sem "agenda.ver_equipe"
      // cria na agenda de outra profissional, mas não lê a linha nova (policy de SELECT) — o
      // RETURNING derrubava o INSERT com 42501 mesmo com a permissão.
      const novoId = novoUuid();
      const { error } = await supabase.from('agendamentos').insert({
        id:                novoId,
        empresa_id:        empresaId,
        cliente_id:        clienteId,
        profissional_id:   profId,
        servico_id:        filled[0].servico_id,
        data_hora_inicio:  inicio.toISOString(),
        data_hora_fim:     fim.toISOString(),
        status:            'agendado',
        valor:             montado.valorTotal,
        observacao:        obs.trim() || null,
        pacote_cliente_id: pacoteClienteIdFinal,
      });
      if (error) { setSalvando(false); setErro(mensagemErroBanco(error, 'criar agendamento')); return; }
      agId = novoId;

      // Pagou adiantado: uma linha já paga com o valor informado (no lugar da taxa de reserva).
      if (pagouAdiantado && clienteId) {
        // Configuração ainda não chegou e a pessoa não mexeu na validade: lê o padrão agora
        // (nunca grava "não expira" só porque a leitura atrasou).
        let validadeFinal = validadeAdiantado;
        let validadeOk = true;
        if (!validadeEditadaRef.current && diasPadraoSaldo === undefined) {
          try { validadeFinal = await carregarValidadePadraoEmpresa(supabase, empresaId); }
          catch { validadeOk = false; setAvisoTaxaReserva('Agendamento criado, mas o pagamento adiantado não entrou no saldo. Adicione na ficha da cliente.'); }
        }
        const credito = !validadeOk ? null : buildCreditoSaldoInsert({
          empresaId, clienteId, valor: parseValorBR(valorAdiantado),
          metodo: metodoAdiantado === 'cortesia' ? null : metodoAdiantado,
          validadeDias: validadeFinal, agendamentoOrigemId: agId, userId: meuUserId,
        }, new Date().toISOString());
        if (credito) {
          try { await lancarCredito(supabase, credito); }
          catch (e) {
            console.error('Erro ao registrar saldo:', e);
            setAvisoTaxaReserva('Agendamento criado, mas o pagamento adiantado não entrou no saldo. Adicione na ficha da cliente.');
          }
        }
      // Só cria a linha com o switch "Cobrar taxa de reserva neste atendimento" ligado.
      } else if (aplicarTaxaReserva) {
        const taxaReservaValorNum = parseValorBR(taxaReserva);
        const taxaReservaPayload = buildTaxaReservaInsert({
          empresaId, agendamentoId: agId, clienteId, valor: taxaReservaValorNum,
          jaCobrada: taxaReservaCobrada, metodo: taxaReservaMetodo, cobrar: aplicarTaxaReserva,
        }, new Date().toISOString());
        if (taxaReservaPayload) {
          const { error: erroReserva } = await supabase.from('taxas_reserva').insert(taxaReservaPayload);
          if (erroReserva) {
            console.error('Erro ao registrar taxa de reserva:', erroReserva.message);
            setAvisoTaxaReserva('Agendamento criado, mas a taxa de reserva não pôde ser registrada.');
          }
        }
      }
    }

    }

    const { error: errLinhas } = await supabase.from('agendamento_servicos').insert(
      linhasGravar.map((l, i) => ({
        agendamento_id:  agId,
        servico_id:      l.servico_id,
        valor:           l.valor,
        duracao_minutos: l.duracao_min,
        ordem:           i,
        empresa_id:      empresaId,
      }))
    );
    if (errLinhas) {
      if (!agEditar) setIdCriado({ id: agId, linhas: linhasGravar, inicio, fim });
      setSalvando(false);
      setErro(`O agendamento foi salvo, mas os serviços não: ${mensagemErroBanco(errLinhas, 'salvar os serviços do agendamento')}`);
      return;
    }
    setSalvando(false);
    setSucesso({
      clienteNome:   clientes.find(c => c.id === clienteId)?.nome ?? 'Cliente',
      profNome:      profissionais.find(p => p.id === profId)?.nome ?? 'Profissional',
      servicosNomes: filled.map(l => servicos.find(s => s.id === l.servico_id)?.nome ?? 'Serviço'),
      inicio, fim,
    });
  }

  // Uma atualização da agenda durante o aviso não deve reiniciar a contagem nem usar o dia antigo.
  const concluir = useEffectEvent(onSalvo);
  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => concluir(dataDoDia(chaveDiaBRT(sucesso.inicio))), avisoTaxaReserva ? 2600 : 1300);
    return () => clearTimeout(t);
  }, [sucesso, avisoTaxaReserva]);

  const horarioInput = useRef<HTMLInputElement>(null);
  const confirmando = conflitos.length > 0 || !!perguntaPassado;
  function voltarAoHorario() {
    setConflitos([]);
    setPerguntaPassado(null);
    requestAnimationFrame(() => horarioInput.current?.focus());
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || confirmando || criandoCliente || !(e.nativeEvent as SubmitEvent).submitter) return;
    setErro('');
    setConflitos([]);
    setPerguntaPassado(null);
    if (edicaoTravada) { setErro(MSG_CONCLUIDO_COM_COMANDA); return; }
    if (idCriado) { await executarSalvar(idCriado.inicio, idCriado.fim); return; }
    if (bloqueioConflitante) {
      setErro(msgBloqueio(bloqueioConflitante.motivo));
      return;
    }
    const filled = linhas.filter(l => l.servico_id);
    if (!clienteId || filled.length === 0 || !profId) {
      setErro('Preencha cliente, pelo menos um serviço e profissional.');
      return;
    }
    if (!valoresOk) { setErro('Corrija o valor do serviço (use 0 para cortesia).'); return; }
    if (pacoteFixoParcial) { setErro(MOTIVO_SALVAR_PACOTE_PARCIAL); return; }
    if (pagouAdiantado && !agEditar) {
      const msg = validarPagamentoAdiantado(parseValorBR(valorAdiantado), valorTotal);
      if (msg) { setErro(msg); return; }
      if (validadeAdiantado === 0) { setErro(MSG_VALIDADE_INVALIDA); return; }
    } else if (aplicarTaxaReserva && taxaReservaCfg.ativa && !agEditar && !valorDigitadoValido(taxaReserva)) {
      setErro('Corrija o valor da taxa de reserva.'); return;
    }
    const inicio = inicioDe(hora);
    if (!inicio) { setErro('Informe o horário de início.'); return; }
    const fim    = addMinutes(inicio, totalDuracao || 60);

    let confQuery = supabase
      .from('agendamentos')
      .select(`id,data_hora_inicio,data_hora_fim,
        cliente:clientes!agendamentos_cliente_id_fkey(nome),
        servico:servicos(nome)`)
      .eq('empresa_id', empresaId)
      .eq('profissional_id', profId)
      .not('status', 'in', '("cancelado","faltou")')
      .lt('data_hora_inicio', fim.toISOString())
      .gt('data_hora_fim', inicio.toISOString());
    if (agEditar) confQuery = confQuery.neq('id', agEditar.id);
    // O botão fica indisponível também durante a consulta, antes da gravação.
    setSalvando(true);
    const { data: conf, error: errConf } = await confQuery;
    setSalvando(false);
    if (errConf) { setErro(mensagemErroBanco(errConf, 'conferir a agenda')); return; }

    if (conf && conf.length > 0) {
      setPendInicio(inicio);
      setPendFim(fim);
      setMsgConflitoAtual(msgConflito(profissionais.find(p => p.id === profId)?.nome ?? 'Profissional', horaBRT(conf[0].data_hora_inicio)));
      setConflitos(conf.map((c: ConflitoConsulta) => ({
        inicio:  horaBRT(c.data_hora_inicio),
        fim:     horaBRT(c.data_hora_fim),
        cliente: relacionado(c.cliente)?.nome ?? '—',
        servico: relacionado(c.servico)?.nome ?? '—',
      })));
      return;
    }
    await seguirAposConflito(inicio, fim);
  }

  /** Depois do conflito (ou sem conflito): horário passado pede confirmação; senão grava. */
  async function seguirAposConflito(inicio: Date, fim: Date) {
    setConflitos([]);
    const mudouInicio = !agEditar || inicio.getTime() !== parseISO(agEditar.data_hora_inicio).getTime();
    if (mudouInicio && instanteNoPassado(inicio.toISOString(), Date.now())) {
      setPerguntaPassado({ inicio, fim });
      return;
    }
    await executarSalvar(inicio, fim);
  }

  // Bloqueio que colide com o intervalo que o formulário representa agora.
  const bloqueioConflitante = (() => {
    if (!profId) return null;
    const ini = inicioDe(hora);
    if (!ini) return null;
    const fim = addMinutes(ini, totalDuracao || 60);
    // Só trava a edição quando o intervalo/profissional REALMENTE mudou —
    // o trigger 074 usa a mesma condição (is not distinct from). Sem isto,
    // um agendamento que já existia quando o bloqueio foi criado ficaria
    // impossível de editar (até para trocar a observação).
    const mudouIntervalo = !agEditar
      || ini.getTime() !== parseISO(agEditar.data_hora_inicio).getTime()
      || fim.getTime() !== parseISO(agEditar.data_hora_fim).getTime()
      || profId !== (agEditar.profissional?.id ?? '');
    if (!mudouIntervalo) return null;
    return bloqueioEmConflito(bloqueiosDia, profId, ini.toISOString(), fim.toISOString());
  })();

  // Horários em que o atendimento inteiro cabe na agenda escolhida.
  const livres = chaveOcupados && ocupados?.chave === chaveOcupados
    ? horariosLivres(chaveOcupados.split('|')[1], profId, totalDuracao || 60, ocupados.ags, bloqueiosDia, abertoEm, agEditar?.id)
    : null;

  const inputClass = "w-full min-w-0 max-w-full h-10 px-3 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
  const clienteOpts = clientes.map(c => ({ value: c.id, label: c.nome, sub: c.telefone }));
  // Sem 'agenda.gerenciar_outras' o seletor fica travado nela mesma (ou na dona do agendamento já existente).
  const profOpts    = profissionais
    .filter(p => podeOutras || p.id === meuUserId || p.id === agEditar?.profissional?.id)
    .map(p => ({ value: p.id, label: p.nome }));
  const servicoOpts = servicos.map(s => ({ value: s.id, label: s.nome }));

  // Portaliza o modal para <body>: dentro de <main> (que tem overflow-x-hidden)
  // o iOS Safari recorta o position:fixed pela caixa do <main>, deixando faixa
  // de fundo embaixo e cortando o cabeçalho no topo.
  if (typeof document === 'undefined') return null;

  if (sucesso) {
    return createPortal(
      <ModalTeclado aria-label={agEditar ? 'Agendamento atualizado' : 'Agendamento criado'} className="bm-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm"/>
        <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-2.5 py-10 px-6">
          <SucessoCheck icone={28} cor="var(--color-green)" fundo="var(--color-green-soft)" />
          <p className="font-serif text-lg text-text">{agEditar ? 'Agendamento atualizado!' : 'Agendamento criado!'}</p>
          <p className="text-sm text-text-2 truncate max-w-full">{sucesso.clienteNome}</p>
          <p className="text-xs text-text-4">{sucesso.servicosNomes.join(' + ')} · {sucesso.profNome}</p>
          <p className="text-xs text-text-4">
            {horaBRT(sucesso.inicio.toISOString())}–{horaBRT(sucesso.fim.toISOString())}
          </p>
          {avisoTaxaReserva && (
            <p className="text-xs text-amber mt-1">{avisoTaxaReserva}</p>
          )}
        </div>
      </ModalTeclado>,
      document.body,
    );
  }

  return createPortal(
    <ModalTeclado aria-label={agEditar ? 'Editar agendamento' : 'Novo agendamento'} aoFechar={confirmando ? voltarAoHorario : onClose} className="bm-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm md:max-w-3xl max-h-[min(90dvh,calc(100dvh-32px-var(--bm-topo-seguro)))] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <div>
            <h2 className="font-serif text-xl text-text">{agEditar ? 'Editar agendamento' : 'Novo agendamento'}</h2>
            <p className="text-text-3 text-[13px] mt-0.5 first-letter:uppercase">
              {format(dataSel, "EEEE, d 'de' MMMM", { locale: ptBR })}
            </p>
          </div>
          <button type="button" aria-label="Fechar agendamento" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16} />
          </button>
        </div>

        {/* Área rolável (só o conteúdo rola; cabeçalho fica fixo) */}
        <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden">

        {/* Aviso de horário bloqueado — trava dura, sem opção de forçar */}
        {bloqueioConflitante && (
          <div role="alert" className="mx-5 mt-5 rounded-2xl overflow-hidden border" style={{ borderColor: 'var(--color-rose)', background: 'var(--color-rose-soft)' }}>
            <div className="flex items-center gap-2 px-4 pt-4 pb-1">
              <AlertTriangle size={15} strokeWidth={2} style={{ color: 'var(--color-rose)' }}/>
              <p className="text-sm font-bold" style={{ color: 'var(--color-rose)' }}>Horário bloqueado</p>
            </div>
            <p className="text-xs text-text-2 px-4 pb-4">
              {motivoBloqueioLabel(bloqueioConflitante.motivo)} ·{' '}
              {horaBRT(bloqueioConflitante.data_inicio)}–{horaBRT(bloqueioConflitante.data_fim)}.
              {' '}Remova o bloqueio na agenda para poder agendar nesse horário.
            </p>
          </div>
        )}

        {/* Aviso de conflito de horário */}
        {conflitos.length > 0 && (
          <div role="alert" className="mx-5 mt-5 rounded-2xl overflow-hidden border border-amber/30" style={{ background: 'var(--color-amber-soft)' }}>
            <div className="flex items-center gap-2 px-4 pt-4 pb-2">
              <AlertTriangle size={15} className="text-amber flex-shrink-0" strokeWidth={2}/>
              <p className="text-sm font-bold text-amber">Conflito de horário</p>
            </div>
            <p className="text-xs text-text-2 px-4 pb-2">{msgConflitoAtual}</p>
            <div className="px-4 pb-3 flex flex-col gap-1">
              {conflitos.map((c, i) => (
                <p key={i} className="text-xs text-text-2">• {c.inicio}–{c.fim} · {c.cliente} ({c.servico})</p>
              ))}
            </div>
            <div className="flex gap-2 px-4 pb-4">
              <button autoFocus type="button" onClick={voltarAoHorario}
                className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-text-2 hover:bg-bg transition bg-surface">
                Cancelar
              </button>
              <button type="button" disabled={salvando}
                onClick={() => pendInicio && pendFim && seguirAposConflito(pendInicio, pendFim)}
                className="flex-1 h-9 rounded-xl text-on-solid text-xs font-bold transition disabled:opacity-60"
                style={{ background: 'var(--color-amber)' }}>
                {salvando ? 'Salvando...' : agEditar ? 'Salvar assim mesmo' : 'Agendar mesmo assim'}
              </button>
            </div>
          </div>
        )}

        {/* Horário passado: confirma antes de gravar */}
        {perguntaPassado && (
          <div role="alert" className="mx-5 mt-5 rounded-2xl overflow-hidden border border-amber/30" style={{ background: 'var(--color-amber-soft)' }}>
            <div className="flex items-center gap-2 px-4 pt-4 pb-2">
              <AlertTriangle size={15} className="text-amber flex-shrink-0" strokeWidth={2}/>
              <p className="text-sm font-bold text-amber">{MSG_HORARIO_PASSADO}</p>
            </div>
            <div className="flex gap-2 px-4 pb-4">
              <button autoFocus type="button" onClick={voltarAoHorario}
                className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-text-2 hover:bg-bg transition bg-surface">
                Voltar
              </button>
              <button type="button" disabled={salvando}
                onClick={() => { const p = perguntaPassado; setPerguntaPassado(null); executarSalvar(p.inicio, p.fim); }}
                className="flex-1 h-9 rounded-xl text-on-solid text-xs font-bold transition disabled:opacity-60"
                style={{ background: 'var(--color-amber)' }}>
                {salvando ? 'Salvando...' : 'Registrar'}
              </button>
            </div>
          </div>
        )}

        {/* Comanda fechada / serviços pendentes de uma criação anterior */}
        {edicaoTravada && (
          <div role="alert" className="mx-5 mt-5 rounded-xl bg-red-soft text-red text-xs font-semibold px-4 py-3">
            {MSG_CONCLUIDO_COM_COMANDA}
          </div>
        )}
        {idCriado && (
          <div role="alert" className="mx-5 mt-5 rounded-xl bg-red-soft text-red text-xs font-semibold px-4 py-3">
            O agendamento já foi criado, mas os serviços não foram gravados. Clique em &quot;Salvar serviços&quot; para tentar de novo.
          </div>
        )}

        {/* Form */}
        <form onSubmit={salvar} inert={confirmando} aria-busy={salvando}
          onKeyDown={e => {
            if (e.defaultPrevented || e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA' &&
              (e.repeat || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              return;
            }
            avancarComEnter(e);
          }}
          className="novo-ag">
          <div className="novo-ag-col">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13px] font-medium text-text-2">Cliente</label>
              {clienteCriadoFlash ? (
                <span className="bm-pop flex items-center gap-1 text-xs font-semibold text-green">
                  <Check size={12} strokeWidth={3}/>
                  {clienteCriadoFlash} cadastrada
                </span>
              ) : !criandoCliente && pode('clientes.cadastrar') && (
                <button type="button"
                  onClick={() => { setCriandoCliente(true); setErroCliente(''); }}
                  className="flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent-dark transition">
                  <UserPlus size={13} strokeWidth={2}/>
                  Novo cliente
                </button>
              )}
            </div>

            {!criandoCliente ? (
              <div data-foco-inicial>
                <SearchSelect aria-label="Cliente" options={clienteOpts} value={clienteId} onChange={escolherCliente} placeholder="Buscar cliente..." required />
              </div>
            ) : (
              <div className="rounded-xl border border-accent/30 bg-accent/5 p-3 flex flex-col gap-2.5">
                <input
                  autoFocus
                  aria-label="Nome completo" value={novoClienteNome}
                  onChange={e => setNovoClienteNome(e.target.value)}
                  placeholder="Nome completo *"
                  className="w-full h-9 px-3 rounded-lg border border-border bg-surface text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition"
                />
                <input
                  aria-label="Telefone ou WhatsApp" value={novoClienteTelefone}
                  onChange={e => setNovoClienteTelefone(maskPhone(e.target.value))}
                  placeholder="Telefone / WhatsApp *"
                  type="tel"
                  maxLength={15}
                  className="w-full h-9 px-3 rounded-lg border border-border bg-surface text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition"
                />
                {erroCliente && <p className="text-red text-xs">{erroCliente}</p>}
                <div className="flex gap-2">
                  <button type="button"
                    onClick={() => { setCriandoCliente(false); setNovoClienteNome(''); setNovoClienteTelefone(''); setErroCliente(''); }}
                    className="flex-1 h-8 rounded-lg border border-border text-text-2 text-xs font-semibold hover:bg-bg transition">
                    Cancelar
                  </button>
                  <button type="button"
                    disabled={salvandoCliente || !novoClienteNome.trim()}
                    onClick={salvarNovoCliente}
                    className="flex-1 h-8 rounded-lg bg-primary text-on-solid text-xs font-bold hover:bg-primary-dark transition disabled:opacity-50">
                    {salvandoCliente ? 'Cadastrando...' : 'Cadastrar e selecionar'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Lista de serviços (multi) */}
          <div>
            <label className="block text-[13px] font-medium text-text-2 mb-1.5">Serviços</label>
            <div ref={listaServicos} className="flex flex-col gap-2">
              {linhas.map((l) => (
                <div key={l.uid} className="flex flex-col gap-2 rounded-xl p-3" style={{ background: 'var(--color-bg)' }}>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <SearchSelect
                        aria-label="Serviço" options={servicoOpts}
                        value={l.servico_id}
                        onChange={id => onServicoChange(l.uid, id)}
                        placeholder="Buscar serviço..."
                      />
                    </div>
                    {linhas.length > 1 && (
                      <button type="button" aria-label="Remover serviço" onClick={() => removeLinha(l.uid)}
                        className="w-8 h-8 flex-shrink-0 rounded-lg flex items-center justify-center text-text-4 hover:text-red hover:bg-red/10 transition">
                        <X size={13} strokeWidth={2}/>
                      </button>
                    )}
                  </div>
                  {l.servico_id && (
                    <div className="grid grid-cols-2 gap-2 min-w-0">
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium text-text-3 mb-1">Duração (min)</p>
                        <input type="number" aria-label="Duração em minutos" value={l.duracao} min={5} step={5}
                          onChange={e => setLinhas(prev => prev.map(x => x.uid === l.uid ? { ...x, duracao: Number(e.target.value) } : x))}
                          className={inputClass} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium text-text-3 mb-1">Valor (R$)</p>
                        <input type="text" inputMode="decimal" aria-label="Valor do serviço" value={l.valor} placeholder={valorCampo(precoDe(l.servico_id))}
                          onChange={e => setLinhas(prev => prev.map(x => x.uid === l.uid ? { ...x, valor: e.target.value } : x))}
                          aria-invalid={!valorDigitadoValido(l.valor)}
                          className={`${inputClass} ${valorDigitadoValido(l.valor) ? '' : 'border-red'}`} />
                        {!valorDigitadoValido(l.valor) && (
                          <p className="text-[10px] text-red mt-0.5">Valor inválido (use 0 para cortesia)</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
              <button type="button" onClick={addLinha}
                className="flex items-center justify-center gap-1.5 h-9 rounded-xl border border-dashed border-border text-xs font-semibold text-text-3 hover:border-accent hover:text-accent transition">
                <Plus size={12} strokeWidth={2}/> Adicionar serviço
              </button>
            </div>
            {linhas.filter(l => l.servico_id).length > 1 && (
              <p className="text-xs text-text-3 mt-1.5">
                Total: {totalDuracao} min, {fmtBRL(totalValor)}
              </p>
            )}
          </div>

          {clienteId && pacotesCliente.length > 0 && (
            <div>
              <label className="block text-[13px] font-medium text-text-2 mb-1.5">
                Pacote do cliente
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <SearchSelect
                    aria-label="Pacote do cliente"
                    options={pacotesOpcoes.map(p => ({ value: p.id, label: p.nome, sub: p.saldoTexto }))}
                    value={pacoteClienteId}
                    onChange={onPacoteClienteChange}
                    placeholder="Pagar avulso (sem pacote)"
                  />
                </div>
                {pacoteClienteId && (
                  <button type="button" onClick={() => setPacoteClienteId('')}
                    title="Não usar pacote"
                    className="w-8 h-8 flex-shrink-0 rounded-lg flex items-center justify-center text-text-4 hover:text-red hover:bg-red/10 transition">
                    <X size={13} strokeWidth={2}/>
                  </button>
                )}
              </div>

              {/* Histórico de sessões do pacote selecionado — feitas + pendentes */}
              {(() => {
                const p = pacotesCliente.find(x => x.id === pacoteClienteId);
                if (!p) return null;
                return (
                  <div className="mt-2 rounded-xl border border-border bg-bg px-3 py-2.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-text-2">
                        {p.usadas}{p.total != null ? ` de ${p.total}` : ''} {p.usadas === 1 ? 'sessão feita' : 'sessões feitas'}
                      </span>
                      {p.restantes != null && (
                        <span className="text-xs text-text-3">{p.restantes} pendente{p.restantes !== 1 ? 's' : ''}</span>
                      )}
                    </div>
                    {p.sessoes.length === 0 ? (
                      <p className="text-xs text-text-4">Nenhuma sessão feita ainda.</p>
                    ) : (
                      <ul className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                        {p.sessoes.map(s => (
                          <li key={s.id} className="flex items-center justify-between text-xs text-text-3">
                            <span className="truncate pr-2">{s.servico ?? 'Sessão'}</span>
                            <span className="flex-shrink-0 text-text-4">
                              {fmtSessaoData(s.data)} · {s.viaAg ? 'agendada' : 'avulsa'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {clienteId && !pacoteClienteId && pacotesCatalogo.length > 0 && pode('pacotes.vender') && (
            <div>
              <label className="block text-[13px] font-medium text-text-2 mb-1.5">
                Pacote
              </label>
              <div className="flex items-center gap-2">
                <div className={`flex-1 min-w-0 ${formTravado ? 'pointer-events-none opacity-50' : ''}`} aria-disabled={formTravado}>
                  <SearchSelect
                    aria-label="Vender pacote novo" disabled={formTravado}
                    options={pacotesCatalogo.map(p => ({ value: p.id, label: p.nome, sub: fmtBRL(p.preco) }))}
                    value={vendendoPacoteId ?? ''}
                    onChange={onPacoteVenderChange}
                    placeholder="Vender pacote novo..."
                  />
                </div>
              </div>
              <p className="text-[11px] text-text-4 mt-1">A venda abre com &quot;Cobrar na comanda&quot;: o valor entra ao fechar a comanda.</p>
            </div>
          )}

          {/* Pacote vendido agora fora da lista de elegíveis (ex.: combo): vinculado mesmo assim. */}
          {pacoteVendido && pacoteVendido.clienteId === clienteId && pacoteClienteId === pacoteVendido.id
            && !pacotesCliente.some(p => p.id === pacoteVendido.id) && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-green/20 bg-green-soft px-3 py-2">
              <span className="text-xs font-semibold text-text-2 truncate">Pacote vendido agora: {pacoteVendido.nome}</span>
              <button type="button" onClick={() => setPacoteClienteId('')}
                title="Não usar pacote neste atendimento"
                className="w-7 h-7 flex-shrink-0 rounded-lg flex items-center justify-center text-text-4 hover:text-red hover:bg-red/10 transition">
                <X size={13} strokeWidth={2}/>
              </button>
            </div>
          )}
          {avisoPacoteExibido && <p className="text-xs text-amber">{avisoPacoteExibido}</p>}
          {erroPacotes && <p className="text-xs text-red">{erroPacotes}</p>}

          {/* Portal próprio: o modal de agendamento recorta position:fixed (ver comentário do createPortal abaixo). */}
          {vendendoPacoteId && clienteId && createPortal(
            <VenderPacoteModal
              empresaId={empresaId}
              pacotes={pacotesCatalogo}
              pacoteInicialId={vendendoPacoteId}
              padraoCobranca="comanda"
              clienteInicial={{ id: clienteId, nome: clientes.find(c => c.id === clienteId)?.nome ?? 'Cliente' }}
              travarCliente
              onClose={() => setVendendoPacoteId(null)}
              onVendido={onPacoteVendido}
            />,
            document.body,
          )}

          {clienteDaObs && servicosEscolhidos.length > 0 && <ObservacoesDoHorario soAviso cliente={clienteDaObs} servicoIds={servicosEscolhidos} />}
          </div>

          <div className="novo-ag-col">
          <div>
            <label className="block text-[13px] font-medium text-text-2 mb-1.5">Profissional</label>
            <SearchSelect aria-label="Profissional" options={profOpts} value={profId} onChange={setProfId} placeholder="Selecionar profissional..." required />
          </div>

          <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="data-agendamento" className="block text-[13px] font-medium text-text-2 mb-1.5">Data</label>
            <EntradaData id="data-agendamento" required mostrar={format(dataSel, 'yyyy-MM-dd')} defaultValue={format(dataSel, 'yyyy-MM-dd')}
              onChange={e => {
                if (!e.target.value) return;
                limparAvisoData();
                setDataSel(dataDoDia(e.target.value));
              }}
              className={inputClass} />
          </div>

          <div className="min-w-0">
            <label htmlFor="hora-agendamento" className="block text-[13px] font-medium text-text-2 mb-1.5">Horário de início</label>
            {/* Sugestões de 15 em 15 min (horariosDoDia, igual ao app) e digitação livre de qualquer horário. */}
            <input ref={horarioInput} id="hora-agendamento" type="time" list="horarios-agendamento" value={hora} onChange={e => setHora(e.target.value)} required className={inputClass} />
            <datalist id="horarios-agendamento">
              {horariosDoDia(janelaDoDia([])).map(h => <option key={h} value={h} />)}
            </datalist>
            {totalDuracao > 0 && (() => {
              const ini = inicioDe(hora);
              if (!ini) return null;
              return <p className="text-xs text-text-3 mt-1">Término previsto: {horaBRT(addMinutes(ini, totalDuracao).toISOString())}</p>;
            })()}
          </div>
          </div>

          {livres && (livres.length > 0 ? (
            <div className="livres" role="group" aria-label="Horários livres">
              <p>Horários livres para {totalDuracao || 60} min</p>
              <div>
                {livres.map(h => (
                  <button key={h} type="button" aria-pressed={h === hora} onClick={() => setHora(h)}>{h}</button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-text-3">Sem horário livre para {totalDuracao || 60} min neste dia, entre 8h e 20h.</p>
          ))}

          {!agEditar && clienteId && (
            <PagamentoAdiantadoCampo
              ligado={pagouAdiantado}
              onLigado={v => { setPagouAdiantado(v); if (!v) { setAdiantadoEditado(null); setMetodoAdiantado(null); } }}
              valor={valorAdiantado}
              onValor={setAdiantadoEditado}
              metodo={metodoAdiantado} onMetodo={setMetodoAdiantado}
              total={valorTotal} inputClass={inputClass}
              validadeDias={validadeAdiantado} onValidadeDias={d => { validadeEditadaRef.current = true; setValidadeAdiantado(d); }}
              diasPadrao={diasPadraoSaldo ?? null}
              saldoDisponivel={saldoCliente}
            />
          )}

          {taxaReservaCfg.ativa && !agEditar && !pagouAdiantado && (
            <div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aplicarTaxaReserva}
                  onChange={e => setAplicarTaxaReserva(e.target.checked)}
                  className="w-4 h-4 rounded border-border accent-primary"
                />
                <span className="text-[13px] font-medium text-text-2">Cobrar taxa de reserva neste atendimento</span>
              </label>
              {aplicarTaxaReserva && (
                <div className="mt-2">
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                    <input
                      aria-label="Valor da taxa de reserva" value={taxaReserva}
                      onChange={e => setTaxaEditadaManual(e.target.value)}
                      inputMode="decimal" placeholder="0,00"
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  {parseValorBR(taxaReserva) > 0 && (
                    <>
                      <label className="flex items-center gap-2 mt-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={taxaReservaCobrada}
                          onChange={e => { setTaxaReservaCobrada(e.target.checked); if (!e.target.checked) setTaxaReservaMetodo(null); }}
                          className="w-4 h-4 rounded border-border accent-primary"
                        />
                        <span className="text-xs text-text-2">Já foi cobrada?</span>
                      </label>
                      {taxaReservaCobrada && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {METODOS_TAXA.map(m => (
                            <button key={m.key} type="button" aria-pressed={taxaReservaMetodo === m.key}
                              onClick={() => setTaxaReservaMetodo(prev => prev === m.key ? null : m.key)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                                taxaReservaMetodo === m.key
                                  ? 'bg-primary text-on-solid border-primary'
                                  : 'bg-bg text-text-2 border-border hover:border-primary/40'
                              }`}>
                              {m.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="obs-agendamento" className="block text-[13px] font-medium text-text-2 mb-1.5">{temObsPorServico ? 'Só para este horário' : 'Observação'} <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
            <textarea id="obs-agendamento" value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder={temObsPorServico ? 'Exemplo: vai a um casamento, quer mais marcado' : 'Notas sobre o atendimento...'}
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none" />
          </div>
          </div>

          <div className="novo-ag-pe">

          {pacoteFixoParcial && !idCriado && erro !== MOTIVO_SALVAR_PACOTE_PARCIAL && (
            <p className="text-red text-xs text-center">{MOTIVO_SALVAR_PACOTE_PARCIAL}</p>
          )}
          {erro && <p role="alert" className="text-red text-sm text-center">{erro}</p>}

          <div className="flex items-center gap-3 mt-1">
            {agEditar && podeExcluir && (
              <button type="button" onClick={abrirConfirmExcluir}
                className="h-10 px-3 rounded-xl text-sm font-semibold text-red hover:bg-red-soft transition flex items-center gap-1.5">
                <Trash2 size={14} strokeWidth={2}/> Excluir
              </button>
            )}
            {agEditar && !podeExcluir && motivoBloqueioExcluir && pode('agenda.excluir') && (
              <span className="text-xs text-text-4" title={motivoBloqueioExcluir}>Não pode excluir</span>
            )}
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
            <button type="submit" disabled={salvando || criandoCliente || (!!bloqueioConflitante && !idCriado) || edicaoTravada || !valoresOk || (pacoteFixoParcial && !idCriado)} className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold hover:bg-primary-dark transition disabled:opacity-60">
              {salvando ? 'Salvando...' : idCriado ? 'Salvar serviços' : agEditar ? 'Salvar alterações' : 'Agendar'}
            </button>
          </div>
          </div>
        </form>
        </div>
      </div>

      {confirmarExcluir && agEditar && (
        <ConfirmDialog
          open
          variant="danger"
          title="Excluir agendamento"
          message={`Excluir o agendamento de ${agEditar.cliente?.nome ?? 'cliente'}? Esta ação não pode ser desfeita.${avisoTaxaExcluir}`}
          confirmLabel="Excluir"
          loading={excluindo}
          onConfirm={excluirAgendamento}
          onCancel={() => setConfirmarExcluir(false)}
        />
      )}
    </ModalTeclado>,
    document.body,
  );
}

// ── Timeline do dia ───────────────────────────────────────────

// Janela (horas visíveis), posições e clique vêm de `./visoes` — em Brasília, esticando a
// janela 7h–21h para caber todo atendimento e bloqueio do dia (nenhum card cortado).

/** Verifica se dois agendamentos se sobrepõem no tempo */
function sobrepoem(a: Ag, b: Ag): boolean {
  return instanteMs(a.data_hora_inicio) < instanteMs(b.data_hora_fim) && instanteMs(a.data_hora_fim) > instanteMs(b.data_hora_inicio);
}

/**
 * Atribui lanes (faixas verticais internas) para agendamentos de uma coluna.
 * Ex: dois agendamentos simultâneos ficam em lane 0 e lane 1.
 */
function computeLanes(colAgs: Ag[]): Map<string, { lane: number; totalLanes: number }> {
  const sorted = [...colAgs].sort((a, b) => instanteMs(a.data_hora_inicio) - instanteMs(b.data_hora_inicio));
  const result  = new Map<string, { lane: number; totalLanes: number }>();
  const laneEnd: number[] = []; // fim do último ag em cada lane

  for (const ag of sorted) {
    let lane = laneEnd.findIndex(end => end <= instanteMs(ag.data_hora_inicio));
    if (lane === -1) lane = laneEnd.length;
    laneEnd[lane] = instanteMs(ag.data_hora_fim);
    result.set(ag.id, { lane, totalLanes: 1 });
  }

  // Segunda passagem: ajusta totalLanes para o grupo de sobreposição
  for (const ag of sorted) {
    const group = sorted.filter(o => sobrepoem(ag, o));
    const maxLane = group.reduce((m, o) => Math.max(m, result.get(o.id)!.lane), 0);
    const tl = maxLane + 1;
    for (const o of group) {
      const entry = result.get(o.id)!;
      if (tl > entry.totalLanes) entry.totalLanes = tl;
    }
  }

  return result;
}

// ── Modal de bloqueio ─────────────────────────────────────────

function NovoBloqueioModal({ data, empresaId, meuUserId, membros, bloqueio, onClose, onSalvo, onRemover }: {
  data: Date;
  empresaId: string;
  meuUserId: string;
  meuNome: string;
  membros: { id: string; nome: string }[];
  /** Preenchido = editar este bloqueio (sem ele, cria um novo). */
  bloqueio?: Bloqueio;
  onClose: () => void;
  onSalvo: (b: Bloqueio) => void;
  onRemover?: () => void;
}) {
  useScrollLock();
  const { pode } = usePermissoes();
  const ehGestao = podeSelecionarEscopoGeral(pode('agenda.aprovar_bloqueios'));

  const editando = !!bloqueio;
  const inicial = bloqueio ? formDoBloqueio(bloqueio) : null;
  const [escopo,   setEscopo]   = useState<EscopoBloqueio>(inicial?.escopo ?? 'profissional');
  const [profId,   setProfId]   = useState(inicial?.profissionalId ?? '');
  const [motivo,   setMotivo]   = useState<FormBloqueio['motivo']>(inicial?.motivo ?? 'folga');
  const [titulo,   setTitulo]   = useState(inicial?.titulo ?? '');
  const [horaIni,  setHoraIni]  = useState(inicial?.horaInicio ?? '08:00');
  const [horaFim,  setHoraFim]  = useState(inicial?.horaFim ?? '09:00');
  const [dataBl,   setDataBl]   = useState(inicial?.dataInicio ?? format(data, 'yyyy-MM-dd'));
  // Só o bloqueio que já dura vários dias mostra o último dia; os demais começam e terminam na mesma data.
  const variosDias = !!inicial && inicial.dataFim !== inicial.dataInicio;
  const [dataFimBl, setDataFimBl] = useState(inicial?.dataFim ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');

  const form: FormBloqueio = {
    escopo, profissionalId: profId, motivo, titulo,
    dataInicio: dataBl, dataFim: variosDias ? dataFimBl : dataBl, horaInicio: horaIni, horaFim,
  };

  // Atendimentos já marcados no horário: só avisa (o bloqueio impede novos, não desmarca ninguém).
  const periodoAtual = periodoDoFormBloqueio(form, ehGestao);
  const [iniConf, fimConf] = 'erro' in periodoAtual ? ['', ''] : [periodoAtual.inicio, periodoAtual.fim];
  const profConf = !ehGestao ? meuUserId : escopo === 'geral' ? null : profId;
  const consultaHorario = useMemo(() => ({ empresaId, inicioIso: iniConf, fimIso: fimConf, profissionalId: profConf }),
    [empresaId, iniConf, fimConf, profConf]);
  const [conferencia, setConferencia] = useState<{
    consulta: typeof consultaHorario; itens: AtendimentoNoPeriodo[]; erro: boolean;
  }>();
  const atual = conferencia?.consulta === consultaHorario ? conferencia : undefined;
  const noHorario = atual?.itens ?? [];
  const erroConferencia = atual?.erro ?? false;
  useEffect(() => {
    if (!consultaHorario.inicioIso) return;
    let vale = true;
    const t = setTimeout(() => {
      carregarAtendimentosNoPeriodo(supabase, consultaHorario)
        .then(itens => { if (vale) setConferencia({ consulta: consultaHorario, itens, erro: false }); })
        .catch(() => { if (vale) setConferencia({ consulta: consultaHorario, itens: [], erro: true }); });
    }, 300);
    return () => { vale = false; clearTimeout(t); };
  }, [consultaHorario]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(''); setSalvando(true);

    if (ehGestao && escopo === 'profissional' && !profId) {
      setErro('Escolha o profissional.'); setSalvando(false); return;
    }

    const periodo = periodoDoFormBloqueio(form, ehGestao);
    if ('erro' in periodo) { setErro(periodo.erro); setSalvando(false); return; }

    if (bloqueio) {
      const { data: rows, error } = await supabase
        .from('agenda_bloqueios')
        .update(montarUpdateBloqueio(form, periodo, ehGestao))
        .eq('id', bloqueio.id)
        .select('id, profissional_id, titulo, data_inicio, data_fim, escopo, motivo, situacao, criado_por');
      setSalvando(false);
      if (error) { setErro(mensagemErroBanco(error, 'salvar o bloqueio')); return; }
      if (!rows || rows.length === 0) { setErro(MSG_BLOQUEIO_NAO_EDITADO); return; }
      onSalvo(rows[0] as Bloqueio);
      return;
    }

    const insert = montarInsertBloqueio({
      podeAprovarBloqueios: ehGestao,
      meuUserId,
      empresaId,
      escopo,
      profissionalId: profId || null,
      motivo,
      titulo,
      dataInicio: periodo.inicio,
      dataFim: periodo.fim,
    });

    const { data: row, error } = await supabase
      .from('agenda_bloqueios')
      .insert(insert)
      .select('id, profissional_id, titulo, data_inicio, data_fim, escopo, motivo, situacao, criado_por')
      .single();

    setSalvando(false);
    if (error) { setErro(error.message); return; }
    onSalvo(row as Bloqueio);
  }

  const inputCls = "w-full min-w-0 max-w-full h-10 px-3 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
  const labelCls = "block text-[13px] font-medium text-text-2 mb-1";

  return (
    <ModalTeclado aria-label={editando ? 'Editar bloqueio' : 'Bloquear horário'} aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[min(90dvh,calc(100dvh-32px-var(--bm-topo-seguro)))] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Ban size={16} style={{ color: 'var(--color-rose)' }} strokeWidth={2}/>
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 18, fontWeight: 600, color: 'var(--color-ink)' }}>
                {!editando ? 'Bloquear horário' : ehGestao ? 'Editar bloqueio' : 'Editar pedido de bloqueio'}
              </h2>
            </div>
            {/* Profissional (padrão 2026-12): o bloqueio é sempre dela; o aviso fica sob o título. */}
            {!ehGestao && !editando && <p className="text-xs text-text-4 mt-1">Vai para aprovação da dona ou gestora.</p>}
            {editando && bloqueio.situacao === 'pendente' && <p className="text-xs text-text-3 mt-1">Continua aguardando aprovação.</p>}
          </div>
          <button type="button" aria-label="Fechar bloqueio" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>

        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="p-5 flex flex-col gap-3 min-w-0">
          {ehGestao ? (
            <>
              <div>
                <label className={labelCls}>Tipo de bloqueio</label>
                <div className="flex rounded-xl border border-border overflow-hidden">
                  <button type="button" aria-pressed={escopo === 'profissional'} onClick={() => setEscopo('profissional')}
                    className={`flex-1 h-10 text-sm font-semibold transition ${escopo === 'profissional' ? 'bg-primary text-on-solid' : 'text-text-2 hover:bg-bg'}`}>
                    Um profissional
                  </button>
                  <button type="button" aria-pressed={escopo === 'geral'} onClick={() => setEscopo('geral')}
                    className={`flex-1 h-10 text-sm font-semibold transition ${escopo === 'geral' ? 'bg-primary text-on-solid' : 'text-text-2 hover:bg-bg'}`}>
                    Toda a agenda
                  </button>
                </div>
              </div>
              {escopo === 'profissional' && (
                <div>
                  <label className={labelCls}>Profissional</label>
                  <select aria-label="Profissional do bloqueio" value={profId} onChange={e => setProfId(e.target.value)} className={inputCls}>
                    <option value="">Selecione...</option>
                    {membros.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                </div>
              )}
            </>
          ) : null}

          <div>
            <label className={labelCls}>Motivo</label>
            <select aria-label="Motivo" value={motivo} onChange={e => setMotivo(MOTIVOS_BLOQUEIO.find(m => m.key === e.target.value)?.key ?? 'outro')} className={inputCls} required>
              {MOTIVOS_BLOQUEIO.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>

          <div>
            <label className={labelCls}>Detalhe <span className="normal-case font-normal text-text-4">(opcional)</span></label>
            <input aria-label="Detalhe do bloqueio" value={titulo} onChange={e => setTitulo(e.target.value)}
              placeholder="Ex: Dentista, Viagem..." className={inputCls}/>
          </div>

          <div>
            <label className={labelCls}>{variosDias ? 'Primeiro dia' : 'Data'}</label>
            <EntradaData aria-label={variosDias ? 'Primeiro dia' : 'Data do bloqueio'} value={dataBl} onChange={e => setDataBl(e.target.value)} className={inputCls}/>
          </div>
          {variosDias && (
            <div>
              <label className={labelCls}>Último dia</label>
              <EntradaData aria-label="Último dia" value={dataFimBl} onChange={e => setDataFimBl(e.target.value)} className={inputCls}/>
            </div>
          )}

          <div className="flex gap-3 min-w-0">
            <div className="w-28 min-w-0">
              <label className={labelCls}>Início</label>
              <input type="time" aria-label="Início do bloqueio" value={horaIni} onChange={e => setHoraIni(e.target.value)} className={inputCls}/>
            </div>
            <div className="w-28 min-w-0">
              <label className={labelCls}>Fim</label>
              <input type="time" aria-label="Fim do bloqueio" value={horaFim} onChange={e => setHoraFim(e.target.value)} className={inputCls}/>
            </div>
          </div>

          {noHorario.length > 0 && (
            <div role="status" className="rounded-xl px-3 py-2.5 text-[13px] leading-snug text-text" style={{ background: 'var(--color-amber-soft)' }}>
              <p className="font-semibold">Já há {noHorario.length === 1 ? 'atendimento' : 'atendimentos'} nesse horário</p>
              {noHorario.slice(0, 4).map(a => (
                <p key={a.id} className="tabular-nums">{rotuloDataHoraBRT(a.data_hora_inicio)}–{horaBRT(a.data_hora_fim)} · {a.cliente?.nome ?? 'Sem cliente'}</p>
              ))}
              {noHorario.length > 4 && <p>e mais {noHorario.length - 4}</p>}
              <p className="mt-1 text-text-2">{noHorario.length === 1 ? 'Ele continua marcado.' : 'Eles continuam marcados.'} O bloqueio só impede novos.</p>
            </div>
          )}
          {erroConferencia && <p className="text-[13px] text-text-3">Não foi possível conferir se há atendimentos nesse horário.</p>}

          {erro && <p className="text-sm" style={{ color: 'var(--color-rose)' }}>{erro}</p>}

          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
              Cancelar
            </button>
            <button type="submit" disabled={salvando}
              className="flex-1 h-10 rounded-xl text-on-solid text-sm font-bold transition disabled:opacity-60"
              style={{ background: editando ? 'var(--color-primary)' : 'var(--color-rose)' }}>
              {salvando ? 'Salvando...' : editando ? 'Salvar' : ehGestao ? 'Bloquear' : 'Pedir bloqueio'}
            </button>
          </div>
          {editando && onRemover && (
            <button type="button" onClick={onRemover} disabled={salvando}
              className="h-10 rounded-xl text-sm font-semibold hover:bg-bg transition" style={{ color: 'var(--color-rose)' }}>
              {ehGestao ? 'Remover bloqueio' : 'Cancelar pedido'}
            </button>
          )}
        </form>
      </div>
    </ModalTeclado>
  );
}

/**
 * PendentesBloqueioBtn — pílula "Pendentes (N)" + modal de aprovação.
 *
 * Só aparece quando há pedidos de bloqueio aguardando (some com lista vazia).
 * Cada item mostra autor, janela de horário e motivo; "Aprovar" (verde) age
 * direto, "Recusar" abre um passo de confirmação inline antes de apagar.
 */
function PendentesBloqueioBtn({ pendentes, onAprovar, onRecusar }: {
  pendentes: BloqueioPendente[];
  onAprovar: (id: string) => void;
  onRecusar: (id: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [confirmarRecusa, setConfirmarRecusa] = useState<string | null>(null);
  useScrollLock(aberto && pendentes.length > 0);
  if (pendentes.length === 0) return null;

  return (
    <>
      <button onClick={() => setAberto(true)}
        className="ag-pendentes press flex items-center gap-2 px-3 h-10 rounded-lg text-sm font-semibold border transition"
        style={{ borderColor: 'color-mix(in srgb, var(--color-amber) 45%, transparent)', color: 'var(--color-amber)', background: 'var(--color-amber-soft)' }}
        title="Bloqueios aguardando aprovação">
        <AlertTriangle size={14} strokeWidth={2}/><span>Pendentes ({pendentes.length})</span>
      </button>

      {aberto && (
        <ModalTeclado aria-label="Bloqueios pendentes" aoFechar={() => setAberto(false)} className="bm-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setAberto(false)}/>
          <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-md max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 18, fontWeight: 600, color: 'var(--color-ink)' }}>
                Bloqueios pendentes
              </h2>
              <button type="button" aria-label="Fechar bloqueios pendentes" onClick={() => setAberto(false)} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
                <X size={16}/>
              </button>
            </div>
            <div className="p-4 flex flex-col gap-3">
              {pendentes.map(b => (
                <div key={b.id} className="rounded-xl border border-border p-3">
                  <p className="font-semibold text-text text-sm">{b.autorNome}</p>
                  <p className="text-xs text-text-3 mt-0.5">
                    {rotuloDataHoraBRT(b.data_inicio)}–{horaBRT(b.data_fim)}
                    {' · '}{motivoBloqueioLabel(b.motivo)}
                  </p>
                  {b.titulo && b.titulo !== motivoBloqueioLabel(b.motivo) && (
                    <p className="text-xs text-text-4 italic mt-0.5">{b.titulo}</p>
                  )}
                  {confirmarRecusa === b.id ? (
                    <div className="flex gap-2 mt-2">
                      <button onClick={() => { onRecusar(b.id); setConfirmarRecusa(null); }}
                        className="flex-1 h-8 rounded-lg text-on-solid text-xs font-bold" style={{ background: 'var(--color-rose)' }}>
                        Confirmar recusa
                      </button>
                      <button onClick={() => setConfirmarRecusa(null)}
                        className="flex-1 h-8 rounded-lg border border-border text-text-2 text-xs font-semibold">
                        Voltar
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2 mt-2">
                      <button onClick={() => onAprovar(b.id)}
                        className="flex-1 h-8 rounded-lg text-on-solid text-xs font-bold" style={{ background: 'var(--color-green)' }}>
                        Aprovar
                      </button>
                      <button onClick={() => setConfirmarRecusa(b.id)}
                        className="flex-1 h-8 rounded-lg border border-border text-text-2 text-xs font-semibold hover:bg-bg">
                        Recusar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </ModalTeclado>
      )}
    </>
  );
}

/** Painel do atendimento: gaveta à direita no computador, de baixo para cima no celular. */
function ModalDetalhe({ apenasMobile = false, onClose, children }: {
  apenasMobile?: boolean; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <ModalTeclado aria-label="Detalhes do atendimento" aoFechar={onClose} className={`${apenasMobile ? 'lg:hidden bm-modal-mobile' : 'bm-modal'} gaveta-ag fixed inset-0 z-50`}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="gaveta-ag-caixa">
        <div className="gaveta-ag-topo">
          <h2>Atendimento</h2>
          <button type="button" aria-label="Fechar detalhes" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="gaveta-ag-corpo">{children}</div>
      </div>
    </ModalTeclado>
  );
}

/** Confirmar ou voltar para agendado não fecha o detalhe; as outras mudanças abrem outra tela por cima. */
function mudarNoDetalhe(ag: Ag, onStatus: (id: string, s: string) => void, fechar: () => void) {
  return (id: string, s: string) => {
    const simples = (x: string) => x === 'agendado' || x === 'confirmado';
    if (!simples(ag.status) || !simples(s)) fechar();
    onStatus(id, s);
  };
}

/** "Agora, 11:20" leva a grade ao horário atual; em outro dia vira "Hoje" e volta para a data. */
function BotaoHoje({ noDia, onClick }: { noDia: boolean; onClick: () => void }) {
  const agora = useAgora();
  return (
    <button type="button" className="ag-botao ir-agora" title={noDia ? 'Voltar ao horário atual (H)' : 'Voltar para hoje (H)'} onClick={onClick}>
      {noDia ? <><i aria-hidden />Agora, {horaBRT(agora)}</> : 'Hoje'}
    </button>
  );
}

/**
 * TimelineView — Visão por hora dos agendamentos do dia.
 *
 * Uma coluna por profissional (`colunasDaTimeline`): só a escolhida, ou todas em
 * "Todas as profissionais", com o nome no topo e rolagem horizontal. Agendamentos são
 * blocos posicionados pelo horário e duração (Brasília) dentro da janela do dia.
 * Sobreposições são detectadas e exibidas lado a lado.
 * Clicar num bloco abre o detalhe no painel lateral; arrastar muda o horário (`mover`).
 */
function TimelineView({
  ags, vespera = [], bloqueios, profissionaisEmpresa, filtro, loading, empresaId, categoriasCustom, onStatus, dataSel, onEditar, onRepetir, onNovo, onEditarBloqueio, onPedirRemoverBloqueio, onAvisoBloqueio, meuUserId, podeAlterar,
  mover, busca = '', abrirId, onAberto, sinalAgora = 0, apoio,
}: {
  ags: Ag[]; bloqueios: Bloqueio[]; profissionaisEmpresa: { id: string; nome: string; foto_url?: string | null }[];
  /** Atendimentos da véspera que passam da meia-noite: bloco recortado a partir de 00:00, fora do resumo. */
  vespera?: Ag[];
  /** Profissional escolhida ou "todas" (já validado contra `agenda.ver_equipe`). */
  filtro: FiltroProfissional;
  loading: boolean; empresaId: string;
  /** Categorias personalizadas da empresa: a cor de cada bloco é a da categoria do serviço. */
  categoriasCustom: CategoriaCustom[];
  onStatus: (id: string, s: string) => void;
  dataSel: Date;
  onEditar?: (ag: Ag) => void;
  onRepetir?: (ag: Ag) => void;
  onNovo: (params: { hora: string; profId: string }) => void;
  onEditarBloqueio: (b: Bloqueio) => void;
  onPedirRemoverBloqueio: (b: Bloqueio) => void;
  onAvisoBloqueio: (msg: string) => void;
  meuUserId: string;
  /** Falso = atendimento de outra profissional sem `agenda.gerenciar_outras` (só leitura). */
  podeAlterar: (ag: Ag) => boolean;
  mover: ControleMover;
  /** Com busca, quem não combina fica apagado: a grade continua mostrando o dia inteiro. */
  busca?: string;
  /** Atendimento para abrir assim que o dia carregar (vindo da busca na agenda inteira). */
  abrirId?: string | null;
  onAberto?: () => void;
  /** Muda quando a pessoa toca em "Agora": a grade volta ao horário atual. */
  sinalAgora?: number;
  /** Linha de contagens, ao lado da legenda de cores. */
  apoio?: React.ReactNode;
}) {
  const { pode } = usePermissoes();
  const podeAprovarBloqueios = pode('agenda.aprovar_bloqueios');
  const [cartao, setAgSel] = useState<Ag | null>(null);
  // A lista atual reflete mudanças otimistas de status. A véspera tem uma consulta própria.
  const agSel = cartao && (ags.find(a => a.id === cartao.id) ?? vespera.find(a => a.id === cartao.id) ?? cartao);
  const voltarAoCartao = useRef<HTMLButtonElement | null>(null);
  const fecharPainel = useRef<HTMLButtonElement>(null);

  // A versão desktop usa painel lateral. Ao abrir pelo teclado, evita atravessar todos os cartões.
  function verCartao(e: React.MouseEvent<HTMLButtonElement>, ag: Ag | null) {
    e.stopPropagation();
    voltarAoCartao.current = e.detail === 0 ? e.currentTarget : null;
    setAgSel(ag);
  }
  useEffect(() => {
    if (agSel?.id && voltarAoCartao.current && fecharPainel.current?.getClientRects().length) {
      fecharPainel.current.focus();
    }
  }, [agSel?.id]);
  function fecharDetalhes() {
    setAgSel(null);
    voltarAoCartao.current?.focus();
    voltarAoCartao.current = null;
  }
  // Uma busca só para o modal (mobile) e o painel (desktop), que ficam montados juntos.
  const comandaSel = useDetalheComanda(agSel);
  // O painel Detalhes so vira modal no mobile/tablet (lg:hidden). No desktop ele e um
  // painel lateral e travar a pagina seria bug — foi exatamente o problema que
  // motivou a variante .bm-modal-mobile no globals.css.
  useScrollLock(!!agSel, { apenasMobile: true });
  const scrollRef = useRef<HTMLDivElement>(null);
  const topoFixo = useRef<HTMLDivElement>(null);
  const estreita = useTelaEstreita();
  const chaveDia = chaveDiaExibido(dataSel);

  /** Leva a grade até uma altura: no computador rola a própria grade; no celular, a página. */
  function rolarAte(top: number, folga: number, behavior: ScrollBehavior = 'instant') {
    const grade = scrollRef.current;
    if (!grade) return;
    if (estreita) window.scrollTo({ top: Math.max(0, grade.getBoundingClientRect().top + window.scrollY + top - folga - 60), behavior });
    else grade.scrollTo({ top: Math.max(0, top - folga), behavior });
  }

  // Janela do dia: 7h–21h esticada para caber todo atendimento e bloqueio visível.
  const janela = useMemo(() => janelaDoDia(itensDaJanela(chaveDia, ags.map(a => ({ data_hora_inicio: a.data_hora_inicio, data_hora_fim: a.data_hora_fim })), [...bloqueios, ...intervalosDaVespera(vespera)])), [ags, vespera, bloqueios, chaveDia]);
  const alturaTotal = alturaDaJanela(janela);
  const horas = horasDaJanela(janela);

  // Arrastar e o "+ hora" sob o mouse são ligados quando a grade aparece (depois do esqueleto).
  const ligarArrastar = useArrastar(mover, janela);
  const ligarVaga = useVaga(janela);
  const prenderGrade = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    const soltar = [ligarArrastar(el), ligarVaga(el)];
    return () => { scrollRef.current = null; soltar.forEach(f => f?.()); };
  }, [ligarArrastar, ligarVaga]);

  // Rola até o horário atual (ou o começo da janela) quando a grade aparece — ao montar ela
  // ainda é o esqueleto de carregamento, por isso depende de `loading`.
  const posicionarGrade = useEffectEvent(() => {
    // No celular a página abre no alto, com os dias e a busca à vista; "Agora" leva ao horário.
    if (estreita) return;
    rolarAte(topoAgora(new Date().toISOString(), chaveDia, janela) ?? 0, 143);
  });
  useEffect(() => {
    if (!loading) posicionarGrade();
  }, [loading, chaveDia]);

  // Vindo da busca na agenda inteira: abre o atendimento e leva a grade até ele.
  useEffect(() => {
    if (loading || !abrirId) return;
    const ag = ags.find(a => a.id === abrirId);
    if (!ag) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre o atendimento pedido só quando o dia chega
    setAgSel(ag);
    rolarAte(posicaoNaTimeline(ag.data_hora_inicio, ag.data_hora_fim, chaveDia, janela, 26).top, 90);
    onAberto?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, abrirId, ags]);

  // Colunas da timeline: a profissional escolhida, ou todas em "Todas" (sempre, mesmo sem
  // agendamento) + qualquer profissional que apareça só nos agendamentos do dia
  // e não esteja na lista (defensivo — ex.: profissional desativado depois).
  const colunas = useMemo(
    () => colunasComExtras(ags, profissionaisEmpresa, filtro, a => a.profissional),
    [ags, profissionaisEmpresa, filtro],
  );
  const profissionais = colunas.map(c => c.profissional);
  const idsColunas = profissionais.map(p => p.id);

  // Categorias de serviço presentes no dia (legenda de cores)
  const categoriasPresentes = useMemo(() => {
    const set = new Set<string>();
    for (const ag of ags) categoriasDoAg(ag, categoriasCustom).forEach(c => set.add(c));
    return Array.from(set);
  }, [ags, categoriasCustom]);

  // Atualiza a linha sem refazer a consulta nem mover a grade durante a leitura.
  const agora = useAgora();
  const agoraTop = topoAgora(agora, chaveDia, janela);
  const cursor = useHorariosAgenda(chaveDia, janela, colunas.length, agoraTop);
  /** Próxima cliente do dia: o primeiro horário em aberto que ainda não começou. */
  const vezId = chaveDiaBRT(agora) === chaveDia
    ? ags.find(a => (a.status === 'agendado' || a.status === 'confirmado') && instanteMs(a.data_hora_inicio) >= instanteMs(agora))?.id
    : undefined;

  const irParaAgora = useEffectEvent(() => {
    if (agoraTop === null) return;
    rolarAte(agoraTop, 143, movimentoReduzido() ? 'instant' : 'smooth');
  });
  useEffect(() => { if (sinalAgora) irParaAgora(); }, [sinalAgora]);

  /** Clique e teclado passam pelo mesmo bloqueio e pela mesma verificação de permissões. */
  function abrirHorario(horaStr: string, profissionalId: string) {
    const instante = new Date(instanteBRT(chaveDia, horaStr));
    const bl = bloqueioNoInstante(bloqueios, profissionalId, instante.toISOString());
    if (bl) {
      onAvisoBloqueio(msgBloqueio(bl.motivo));
      return;
    }
    onNovo({ hora: horaStr, profId: profissionalId });
  }
  const obs = useObservacoes([...ags, ...vespera].map(a => a.cliente?.id));
  /** O que o cartão avisa sobre a cliente. Depois de concluído não interessa mais. */
  const marcaObs = (ag: Ag) => obs.disponivel && ag.status !== 'concluido' && ag.status !== 'faltou'
    ? marcaDaObservacao(obs.de(ag.cliente?.id, linhasDoAg(ag).map(l => l.id)), ag.observacao) : null;
  const fotos = useMemo(() => new Map(profissionaisEmpresa.map(p => [p.id, p.foto_url])), [profissionaisEmpresa]);

  if (loading) {
    // Mesmo skeleton da navegação (cabeçalho real + semana + grade do dia).
    return <SkGradeAgenda />;
  }

  if (profissionais.length === 0) {
    return (
      <div className="flex items-center gap-3 py-4 px-1 text-text-3 text-sm">
        <span>Nenhum profissional cadastrado ainda.</span>
      </div>
    );
  }

  /* Nomes das profissionais, presos no alto. No celular quem rola é a página, então eles ficam fora da
     área que rola para os lados (dentro dela não prenderiam) e acompanham a rolagem horizontal. */
  const topo = (
    <div className="agenda-topo sticky top-0 z-40 flex">
      <div className="agenda-canto w-10 md:w-12 flex-shrink-0">
    {estreita && (
      <button type="button" aria-label="Voltar ao topo da agenda" title="Voltar ao topo" onClick={() => window.scrollTo({ top: 0, behavior: movimentoReduzido() ? 'instant' : 'smooth' })}>
        <ArrowUp size={18} />
      </button>
    )}
      </div>
      {colunas.map(({ profissional: prof, itens }) => {
        const qtd = itens.filter(a => a.status !== 'cancelado').length;
        return (
          <div key={prof.id} className="bm-cabecalho-prof flex-1" title={prof.nome}>
            <Retrato nome={prof.nome} src={fotos.get(prof.id)} tam={30} equipe />
            <p className="whitespace-nowrap truncate">{prof.nome}</p>
            <span aria-label={qtd ? `${qtd} ${qtd === 1 ? 'atendimento' : 'atendimentos'}` : undefined}>{qtd || 'livre'}</span>
          </div>
        );
      })}
    </div>
  );

  const detalhe = (ag: Ag) => (
    <DetalheAtendimento key={ag.id} ag={ag} comanda={comandaSel} empresaId={empresaId} podeAlterar={podeAlterar(ag)}
      foto={fotos.get(ag.profissional?.id ?? '')}
      onStatus={mudarNoDetalhe(ag, onStatus, () => setAgSel(null))}
      onEditar={onEditar && (a => { setAgSel(null); onEditar(a); })}
      onRepetir={onRepetir && (a => { setAgSel(null); onRepetir(a); })}/>
  );

  return (
    <div className="agenda-dia flex flex-col min-w-0">
      {/* Contagens e legenda: cor de cada categoria de serviço presente no dia */}
      <div className="legenda-dia">
        {apoio}
        {categoriasPresentes.length > 0 && (
          <ul aria-label="Cores das categorias">
            {categoriasPresentes.map(c => {
              const info = infoCategoria(c, categoriasCustom);
              return <li key={c}><i style={{ background: pontoNoTema(info.cor) }}/>{info.label}</li>;
            })}
          </ul>
        )}
      </div>
      <div className="flex gap-4 items-start min-w-0">

      {/* ── Grid de timeline ── */}
      <div className="agenda-quadro flex-1 min-w-0 w-full">

        {/* Área scrollável (nos dois sentidos). Cabeçalho e colunas ficam no mesmo container: em
            "Todas", a rolagem horizontal move os nomes junto com as colunas. */}
        <p id="agenda-atalhos-grade" className="sr-only">
          Setas para cima e para baixo mudam 15 minutos. Esquerda e direita trocam profissional.
          Page Up e Page Down mudam uma hora. Enter abre o formulário sem confirmar.
          Em um atendimento, Shift com as setas muda o horário ou a profissional.
        </p>
        {estreita && <div ref={topoFixo} className="agenda-topo-fixo">{topo}</div>}
        <div ref={prenderGrade} role="group" aria-label="Horários do dia" className="agenda-rolagem overflow-auto"
          onScroll={e => { if (topoFixo.current) topoFixo.current.scrollLeft = e.currentTarget.scrollLeft; }}>
          <div style={{ minWidth: 'max-content' }}>

        {!estreita && topo}

          <div className="agenda-corpo flex relative" onKeyDown={navegarCartoes}>

            {/* Coluna de horas */}
            <div className="agenda-horas w-10 md:w-12 flex-shrink-0" style={{ height: alturaTotal }}>
              {horas.map(h => (
                <span key={h} style={{ top: (h - janela.ini) * TL_HOUR_H }}>{String(h).padStart(2, '0')}:00</span>
              ))}
              {agoraTop !== null && <b style={{ top: agoraTop }}>{horaBRT(agora)}</b>}
            </div>

            {/* Colunas por profissional */}
            {colunas.map(({ profissional: prof, itens: colAgs }, coluna) => {
              // Continuações da véspera entram nas faixas: um atendimento que começa logo depois da
              // meia-noite divide a coluna com elas em vez de ficar por cima.
              const vesperaCol = vespera.filter(v => v.status !== 'faltou' && v.status !== 'cancelado' && (v.profissional?.id ?? v.profissional_id) === prof.id);
              const laneMap = computeLanes([...vesperaCol, ...colAgs]);

              return (
                <div key={prof.id} data-coluna-prof={prof.id} data-coluna-dia={chaveDia}
                  className="bm-coluna-prof flex-1"
                  style={{ height: alturaTotal, '--hora': `${TL_HOUR_H}px` } as React.CSSProperties}
                  onClick={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const horaStr = horaDoClique(e.clientY - rect.top, janela);
                    abrirHorario(horaStr, prof.id);
                  }}>

                  <button type="button" {...cursor.botao(coluna)}
                    aria-label={`Agendar às ${cursor.hora} com ${prof.nome}`} aria-describedby="agenda-atalhos-grade"
                    onClick={e => { e.stopPropagation(); abrirHorario(cursor.hora, prof.id); }}
                    className="agenda-cursor pointer-events-none absolute z-30 flex items-center justify-center gap-2 opacity-0 focus:opacity-100">
                    <span>{cursor.hora}</span>
                    <span aria-hidden>↕ 15 min, Enter</span>
                  </button>

                  {/* Bloqueios de horário */}
                  {/* Quem chama já passa só os visíveis do dia (`bloqueiosVisiveis` + `bloqueiosDoDia`); aqui só os da coluna. */}
                  {bloqueiosDaProfissional(bloqueios, prof.id)
                    .map(bl => {
                      const { top: topBl, height: hBl } = posicaoNaTimeline(bl.data_inicio, bl.data_fim, chaveDia, janela, 20);
                      const pendente    = bl.situacao === 'pendente';
                      const podeRemover = podeAprovarBloqueios
                        || (pendente && bl.criado_por === meuUserId);
                      const faixa = faixaDoBloqueioNoDia(bl, chaveDia).replace('–', ' a ');
                      return (
                        <div key={bl.id}
                          onClick={e => e.stopPropagation()}
                          className={`bloqueio-dia${pendente ? ' pendente' : ''}${hBl < 40 ? ' baixo' : ''}`}
                          style={{ top: topBl + 1, height: hBl - 3 }}>
                          {podeEditarBloqueio(bl, podeAprovarBloqueios, meuUserId) ? (
                            <button type="button" data-cartao onClick={() => onEditarBloqueio(bl)} title="Editar bloqueio"
                              aria-label={`Editar bloqueio de ${prof.nome} às ${horaBRT(bl.data_inicio)}`}>
                              <b>{bl.titulo || 'Bloqueio'}</b>
                            </button>
                          ) : <b>{bl.titulo || 'Bloqueio'}</b>}
                          <span>{faixa}{pendente && ', aguardando aprovação'}</span>
                          {podeRemover && (
                            <button type="button" className="tirar"
                              onClick={e => { e.stopPropagation(); onPedirRemoverBloqueio(bl); }}
                              title="Remover bloqueio" aria-label={`Remover bloqueio de ${prof.nome} às ${horaBRT(bl.data_inicio)}`}>
                              <X size={14} strokeWidth={2}/>
                            </button>
                          )}
                        </div>
                      );
                    })}

                  {/* Continuação da véspera (começou ontem e passa da meia-noite): recortada a partir de 00:00 */}
                  {vesperaCol
                    .map(v => {
                      const { lane: laneV, totalLanes: totalV } = laneMap.get(v.id) ?? { lane: 0, totalLanes: 1 };
                      const { top: topV, height: hV } = posicaoNaTimeline(v.data_hora_inicio, v.data_hora_fim, chaveDia, janela, 26);
                      const selV = agSel?.id === v.id;
                      return (
                        <CartaoDia key={`vespera-${v.id}`} ag={v} categorias={categoriasCustom} top={topV + 1} altura={hV - 3}
                          faixa={laneV} faixas={totalV} aberto={selV} desdeOntem={`desde ontem ${horaBRT(v.data_hora_inicio)}`} obs={marcaObs(v)}
                          onAbrir={e => verCartao(e, selV ? null : v)}/>
                      );
                    })}

                  {/* Atendimentos — cor da categoria do serviço, situação por ícone */}
                  {colAgs.map(ag => {
                    const { lane, totalLanes } = laneMap.get(ag.id) ?? { lane: 0, totalLanes: 1 };
                    const { top, height: h } = posicaoNaTimeline(ag.data_hora_inicio, ag.data_hora_fim, chaveDia, janela, 26);
                    const selecionado = agSel?.id === ag.id;
                    return (
                      <CartaoDia key={ag.id} ag={ag} categorias={categoriasCustom} top={top + 1} altura={h - 3}
                        faixa={lane} faixas={totalLanes} aberto={selecionado} vez={ag.id === vezId} obs={marcaObs(ag)}
                        apagado={!!busca.trim() && !casaBusca(busca, ...camposDaBusca(ag))}
                        movivel={mover.podeMover(ag)}
                        onAbrir={e => verCartao(e, selecionado ? null : ag)}
                        onEditar={() => { if (podeAlterar(ag)) onEditar?.(ag); }}
                        onKeyDown={e => mover.teclar(e, ag.id, idsColunas, janela)}/>
                    );
                  })}
                </div>
              );
            })}

            {/* Linha de agora: uma só, de ponta a ponta */}
            {agoraTop !== null && <div className="agenda-agora" style={{ top: agoraTop }} aria-hidden />}
          </div>
          </div>
        </div>
      </div>

      {/* ── Painel lateral — detalhes do agendamento ── */}
      {agSel && (
        <>
          {/* Celular e tablet: gaveta */}
          <ModalDetalhe apenasMobile onClose={() => setAgSel(null)}>{detalhe(agSel)}</ModalDetalhe>

          {/* Desktop: painel lateral */}
          <div className="painel-ag hidden lg:flex" role="region" aria-label="Detalhes do atendimento"
            onKeyDown={e => {
              if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
                e.preventDefault();
                fecharDetalhes();
              }
            }}>
            <div className="gaveta-ag-topo">
              <h2>Atendimento</h2>
              <button ref={fecharPainel} type="button" onClick={fecharDetalhes} aria-label="Fechar detalhes"><X size={18} /></button>
            </div>
            <div className="gaveta-ag-corpo">{detalhe(agSel)}</div>
          </div>
        </>
      )}

      </div>
    </div>
  );
}

// ── Lista do dia ─────────────────────────────────────────────

function ListaDia({ ags, bloqueios, loading, dataSel, empresaId, onNovo, onStatus, onEditar, onRepetir, onAbrirDia, fotoDe, podeAlterar, nomeProfissional, meuUserId, podeAprovar, onEditarBloqueio, onPedirRemoverBloqueio, categoriasCustom }: {
  ags: Ag[];
  /** Categorias personalizadas: a barra de cada cartão tem a cor da categoria do serviço. */
  categoriasCustom: CategoriaCustom[];
  /** Bloqueios visíveis do dia (mesmo filtro por profissional da Timeline). */
  bloqueios: Bloqueio[];
  loading: boolean; dataSel: Date; empresaId: string;
  onNovo: () => void; onStatus: (id: string, s: string) => void;
  onEditar?: (ag: Ag) => void;
  onRepetir?: (ag: Ag) => void;
  /** Abre a grade de horários do dia. */
  onAbrirDia: () => void;
  fotoDe: (profId?: string) => string | null | undefined;
  /** Falso = atendimento de outra profissional sem `agenda.gerenciar_outras` (só leitura). */
  podeAlterar: (ag: Ag) => boolean;
  nomeProfissional: (id: string) => string | undefined;
  meuUserId: string;
  podeAprovar: boolean;
  onEditarBloqueio: (b: Bloqueio) => void;
  onPedirRemoverBloqueio: (b: Bloqueio) => void;
}) {
  // Detalhe (contatos, comanda e pagamentos): guarda só o id, para refletir a troca de status otimista.
  const [agDetId, setAgDetId] = useState<string | null>(null);
  const agDet = agDetId ? ags.find(a => a.id === agDetId) ?? null : null;
  return (
    <div className="lista-dia">
      {agDet && (
        <DetalheEmGaveta ag={agDet} empresaId={empresaId} foto={fotoDe(agDet.profissional?.id)} podeAlterar={podeAlterar(agDet)}
          onStatus={onStatus} onEditar={onEditar} onRepetir={onRepetir} onClose={() => setAgDetId(null)}/>
      )}
      <div className="lista-dia-topo">
        <h2>
          <span className="first-letter:uppercase">{chaveDiaExibido(dataSel) === hojeBRT() ? 'Hoje' : format(dataSel, "EEEE, d 'de' MMMM", { locale: ptBR })}</span>
          {!loading && <small>{ags.length} {ags.length === 1 ? 'agendamento' : 'agendamentos'}</small>}
        </h2>
        <button type="button" onClick={onAbrirDia}>Abrir o dia</button>
      </div>
      {loading ? (
        <div className="flex flex-col gap-3">
          {[1,2,3].map(i => (
            <div key={i} className="bg-surface border border-border rounded-[10px] p-4 flex items-start gap-3">
              <Sk className="w-[3px] h-14 rounded-full flex-shrink-0"/>
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Sk className="h-4 w-1/2 max-w-[140px]"/>
                  <Sk className="h-5 w-16 rounded-lg flex-shrink-0"/>
                </div>
                <Sk className="h-3 w-2/3 max-w-[180px]"/>
                <Sk className="h-3 w-1/3 max-w-[100px]"/>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
        <BloqueiosDoDia
          bloqueios={bloqueios}
          chaveDia={chaveDiaExibido(dataSel)}
          nomeProfissional={nomeProfissional}
          meuUserId={meuUserId}
          podeAprovar={podeAprovar}
          onEditar={b => { const orig = bloqueios.find(x => x.id === b.id); if (orig) onEditarBloqueio(orig); }}
          onPedirRemover={b => { const orig = bloqueios.find(x => x.id === b.id); if (orig) onPedirRemoverBloqueio(orig); }}
        />
        {ags.length > 0 ? (
        <div className="flex flex-col gap-2">
          {ags.map(ag => (
            <AgCard key={ag.id} ag={ag} cor={corDoAg(ag, categoriasCustom)} onStatus={onStatus} onEditar={onEditar} onDetalhes={a => setAgDetId(a.id)} somenteLeitura={!podeAlterar(ag)}/>
          ))}
          {/* Slot livre */}
          <button type="button" onClick={onNovo}
            className="press flex items-center justify-center gap-2 w-full h-12 rounded-[10px] border border-dashed border-border hover:bg-surface transition-colors">
            <CalendarPlus size={16} style={{ color: 'var(--color-primary)' }} strokeWidth={2}/>
            <span className="text-[13.5px] font-semibold" style={{ color: 'var(--color-primary)' }}>
              Agendar outro horário
            </span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 py-4 px-1 text-text-3 text-sm">
          <span>Nenhum agendamento para este dia.</span>
          <button type="button" onClick={onNovo} className="text-primary font-semibold hover:underline self-start whitespace-nowrap">Agendar um horário</button>
        </div>
        )}
        </>
      )}
    </div>
  );
}

/** Atendimento aberto fora da grade do Dia (Semana e lista do Mês): o mesmo conteúdo, na gaveta. */
function DetalheEmGaveta({ ag, empresaId, foto, podeAlterar, onStatus, onEditar, onRepetir, onClose }: {
  ag: Ag; empresaId: string; foto?: string | null; podeAlterar: boolean;
  onStatus: (id: string, s: string) => void; onEditar?: (ag: Ag) => void; onRepetir?: (ag: Ag) => void; onClose: () => void;
}) {
  const comanda = useDetalheComanda(ag);
  useScrollLock();
  return (
    <ModalDetalhe onClose={onClose}>
      <DetalheAtendimento key={ag.id} ag={ag} comanda={comanda} empresaId={empresaId} foto={foto} podeAlterar={podeAlterar}
        onStatus={mudarNoDetalhe(ag, onStatus, onClose)}
        onEditar={onEditar && (a => { onClose(); onEditar(a); })}
        onRepetir={onRepetir && (a => { onClose(); onRepetir(a); })}/>
    </ModalDetalhe>
  );
}

// ── Tela principal ────────────────────────────────────────────

export default function AgendaPage() {
  const empresaAtiva = useEmpresaAtiva();


  const [view,      setView]      = useState<'semana' | 'mes' | 'timeline'>('timeline');
  const [dataSel,   setDataSel]   = useState(() => dataDoDia(hojeBRT()));
  const [semana,    setSemana]    = useState(() => semanaDoDia(dataDoDia(hojeBRT())));
  const [ags,        setAgs]       = useState<Ag[]>([]);
  // Atendimentos da véspera que passam da meia-noite: só desenhados na Timeline (nunca no resumo, nas listas nem nas contagens).
  const [vespera,    setVespera]   = useState<Ag[]>([]);
  const [bloqueios,  setBloqueios] = useState<Bloqueio[]>([]);
  const [agsMes,     setAgsMes]    = useState<Map<string, AgDoMes[]>>(new Map());
  /** Bloqueios da grade do mês (42 dias), para marcar os dias na visão Mês. */
  const [bloqueiosMes, setBloqueiosMes] = useState<Bloqueio[]>([]);
  const [recargaDia, setRecargaDia] = useState(0);
  const [recargaMes, setRecargaMes] = useState(0);
  const [recargaPendentes, setRecargaPendentes] = useState(0);
  const [empresaId,  setEmpresaId] = useState<string | null>(null);
  const [meuUserId, setMeuUserId] = useState<string>('');
  // Agenda exibida: id de uma profissional ou "todas" (TODAS). Começa na própria
  // pessoa ('' só enquanto a sessão e a preferência carregam). "Todas" só vale com
  // `agenda.ver_equipe` — sem ela, `filtroEfetivo` volta para a própria pessoa. O valor inicial
  // vem da preferência "Minha agenda abre em" (`filtroInicialAgenda`).
  const [filtroProfissional, setFiltroProfissional] = useState<FiltroProfissional>('');
  /** Duas ou mais profissionais marcadas, mas não todas (com uma só ou todas, quem manda é `filtroProfissional`). */
  const [variasProfs, setVariasProfs] = useState<string[] | null>(null);
  const [modal,       setModal]      = useState(false);
  const [modalBloq,   setModalBloq]  = useState(false);
  const [modalParams, setModalParams] = useState<{ hora?: string; profId?: string }>({});
  const [agEditar,   setAgEditar]  = useState<Ag | null>(null);
  const [toastErro,    setToastErro]   = useState('');
  const [erroDia,      setErroDia]     = useState('');
  /** Erro da carga do calendário do mês — aviso fixo no calendário (sem ele, dias sem marca pareceriam vazios). */
  const [erroMes, setErroMes] = useState('');
  const [avaliacaoAg,  setAvaliacaoAg] = useState<{ agId: string; clienteNome: string; clienteId: string } | null>(null);
  const [categoriasCustom, setCategoriasCustom] = useState<CategoriaCustom[]>([]);
  // Profissionais da empresa — base das colunas da timeline (independe de haver
  // agendamento no dia; sem isso a timeline e os bloqueios só apareciam em dias
  // com atendimento). Mesma fonte de dados que membrosAtivos, só que ordenada.
  const [profissionaisEmpresa, setProfissionaisEmpresa] = useState<{ id: string; nome: string; foto_url?: string | null }[]>([]);
  const [membrosAtivos,      setMembrosAtivos]      = useState<{ id: string; nome: string }[]>([]);
  const [bloqueiosPendentes, setBloqueiosPendentes] = useState<BloqueioPendente[]>([]);
  const [bloqueioParaRemover, setBloqueioParaRemover] = useState<Bloqueio | null>(null);
  const [bloqueioEditar, setBloqueioEditar] = useState<Bloqueio | null>(null);
  /** Atendimento aberto na Semana (só o id, para refletir a troca de status otimista). */
  const [agSemanaId, setAgSemanaId] = useState<string | null>(null);
  /** Atendimento que serve de modelo para "Agendar outro igual". */
  const [repetir, setRepetir] = useState<Ag | null>(null);
  /** Atendimento para abrir quando o dia carregar (vindo da busca na agenda inteira). */
  const [abrirId, setAbrirId] = useState<string | null>(null);
  const [procurando, setProcurando] = useState(false);
  const [sinalAgora, setSinalAgora] = useState(0);
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  const avisar = (texto: string, desfazer?: () => void) => setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto, desfazer }));

  const { pode } = usePermissoes();
  // Ver a agenda da equipe e aprovar bloqueios são permissões independentes.
  const ehGestao = pode('agenda.ver_equipe');
  const podeAprovarBloqueios = pode('agenda.aprovar_bloqueios');
  const podeOutras = pode('agenda.gerenciar_outras');
  /** Mesma regra da policy de UPDATE de agendamentos: própria agenda sempre; a de outra só com a chave. */
  const podeAlterarAg = (ag: Ag) => podeMexerNoAgendamento(ag.profissional?.id, meuUserId, podeOutras);
  /** Filtro válido para a carga e as visões ("todas" sem `ver_equipe` vira a própria pessoa). */
  const filtro = filtroEfetivo(filtroProfissional, ehGestao, meuUserId);
  /** Recorte de "algumas": só existe junto com `TODAS`, então some sem `ver_equipe`. */
  const algumas = filtro === TODAS ? variasProfs : null;
  const selecao: SelecaoProfissionais = filtro === TODAS ? algumas : [filtro];
  function mudarSelecao(s: SelecaoProfissionais) {
    setFiltroProfissional(filtroDaSelecao(s));
    setVariasProfs(s && s.length > 1 ? s : null);
  }
  const profissionaisNaTela = useMemo(
    () => daSelecao(profissionaisEmpresa, algumas, p => p.id),
    [profissionaisEmpresa, algumas],
  );
  const chaveDiaSel = chaveDiaExibido(dataSel);
  /** A Semana carrega os 7 dias; as outras visões, só o dia. */
  const porSemana = view === 'semana';
  const chaveCarga = porSemana ? chaveDiaExibido(semanaDoDia(dataSel)[0]) : chaveDiaSel;

  // Cancelado não aparece na agenda — vive só no histórico da cliente.
  // `ags` cru continua sendo a fonte de verdade do revert otimista em
  // `mudarStatus`; toda renderização passa por `agsVisiveis`.
  const agsVisiveis = useMemo(
    () => ags.filter(a => a.status !== 'cancelado'),
    [ags],
  );
  // Ao trocar de visão, `ags` ainda tem o período anterior até a carga chegar: Dia e Mês mostram só o dia escolhido.
  const agsDaTela = useMemo(
    () => porSemana ? agsVisiveis : agsVisiveis.filter(a => chaveDiaBRT(a.data_hora_inicio) === chaveDiaSel),
    [agsVisiveis, porSemana, chaveDiaSel],
  );

  // Clientes agendadas no dia / semana / mês do dia escolhido (inclusive futuros), com o mesmo
  // filtro de profissional da tela. Recarrega quando a lista do dia muda (novo, status, exclusão).
  const consultaResumo = useMemo(() => ({
    empresaId, dia: chaveDiaExibido(dataSel), profissionais: algumas ?? (filtro === TODAS ? null : filtro), ags,
  }), [empresaId, dataSel, filtro, algumas, ags]);
  const [ultimoResumo, setUltimoResumo] = useState<{
    consulta: typeof consultaResumo; resumo: ResumoAgendadas | null; erro: boolean;
  }>();
  // Conserva o resumo anterior durante a atualização, exceto ao mudar de empresa.
  const mesmoEstudio = ultimoResumo?.consulta.empresaId === empresaId;
  const agendadas = {
    resumo: mesmoEstudio ? ultimoResumo?.resumo ?? null : null,
    carregando: !mesmoEstudio || (!ultimoResumo?.resumo && ultimoResumo?.consulta !== consultaResumo),
    erro: mesmoEstudio && !!ultimoResumo?.erro,
  };
  useEffect(() => {
    const { empresaId, dia, profissionais } = consultaResumo;
    if (!empresaId) return;
    let ativo = true;
    carregarResumoAgendadas(supabase, empresaId, dia, profissionais)
      .then(resumo => { if (ativo) setUltimoResumo({ consulta: consultaResumo, resumo, erro: false }); })
      .catch(() => { if (ativo) setUltimoResumo({ consulta: consultaResumo, resumo: null, erro: true }); });
    return () => { ativo = false; };
  }, [consultaResumo]);
  const semanaAgendadas = limitesSemanaDe(chaveDiaExibido(dataSel));

  // Busca no período aberto: cliente, telefone, serviço ou profissional (ignora acentos e maiúsculas).
  const [busca, setBusca] = useState('');
  const campoBusca = useRef<HTMLInputElement>(null);
  const agsDaLista = useMemo(
    () => filtrarPorBusca(agsDaTela, busca, camposDaBusca),
    [agsDaTela, busca],
  );

  function showErro(msg: string) {
    setToastErro(msg);
    setTimeout(() => setToastErro(''), 4000);
  }

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      setEmpresaId(membro?.empresa_id ?? null);
      setMeuUserId(user.id);
      // Valor inicial pela preferência "Minha agenda abre em" (Configurações → Meu perfil).
      // Só aplica depois de carregar: o filtro fica '' (nada é buscado) até aqui. As permissões já
      // vêm do provider; "Todas" exige `agenda.ver_equipe` mesmo com a preferência gravada.
      // Erro ao ler a preferência = abre na própria pessoa. A troca manual não grava nada.
      let preferencia: 'propria' | 'todas' | null = 'propria';
      if (membro?.empresa_id) {
        try { preferencia = await carregarPreferenciaAgenda(supabase, membro.empresa_id, user.id); } catch { /* própria */ }
      }
      if (!ativo) return;
      setFiltroProfissional(filtroInicialAgenda(preferencia ?? 'propria', ehGestao, user.id));
      if (membro?.empresa_id) {
        const souGestao = ehGestao;
        const [{ data: cats }, { data: profs }] = await Promise.all([
          supabase.from('categorias_servico').select('*')
            .eq('empresa_id', membro.empresa_id).order('nome'),
          souGestao
            ? supabase.from('empresa_membros').select('user_id, user:users(id, nome, foto_url)')
                .eq('empresa_id', membro.empresa_id)
                .in('role', ['owner', 'gestor', 'profissional']).eq('ativo', true)
            : supabase.from('empresa_membros').select('user_id, user:users(id, nome, foto_url)')
                .eq('empresa_id', membro.empresa_id).eq('user_id', user.id),
        ]);
        if (!ativo) return;
        setCategoriasCustom((cats ?? []) as CategoriaCustom[]);
        const membrosMapeados = pessoasDaAgenda(profs ?? []);
        setMembrosAtivos(membrosMapeados);
        setProfissionaisEmpresa(
          [...membrosMapeados].sort((a, b) => a.nome.localeCompare(b.nome)),
        );
      }
    })();
    return () => { ativo = false; };
  }, [ehGestao, empresaAtiva.empresaId]);

  // A seleção e as recargas manuais identificam a consulta. Ao trocar o período, a própria
  // renderização mostra o skeleton, sem expor os cartões da seleção anterior durante um quadro.
  const consultaDia = useMemo(() => ({ empresaId, chaveCarga, filtro, algumas, porSemana, recargaDia }),
    [empresaId, chaveCarga, filtro, algumas, porSemana, recargaDia]);
  const [diaCarregado, setDiaCarregado] = useState<typeof consultaDia>();
  /** Última consulta que deu certo: é o período que está desenhado. */
  const [diaNaTela, setDiaNaTela] = useState<typeof consultaDia>();
  const loading = diaCarregado !== consultaDia;
  /** Recarregar o mesmo período não troca a grade pelo esqueleto. */
  const mesmoPeriodo = !!diaNaTela && diaNaTela.empresaId === empresaId && diaNaTela.chaveCarga === chaveCarga
    && diaNaTela.porSemana === porSemana && diaNaTela.filtro === filtro && diaNaTela.algumas?.join() === algumas?.join();
  const carregando = loading && !mesmoPeriodo;
  function recarregarDia() { setRecargaDia(n => n + 1); }

  // Busca agendamentos + bloqueios do dia (ou da semana, na visão Semana) selecionado (Brasília). Em "Todas", de todas as
  // profissionais — paginado, porque o PostgREST corta em 1000 linhas sem avisar.
  const fetchDia = useCallback(async (data: Date, empId: string) => {
    const { startIso: iniDia, endIso: fimDia } = porSemana
      ? limitesSemanaDe(chaveDiaExibido(data))
      : limitesDias(chaveDiaExibido(data), chaveDiaExibido(data));

    return Promise.all([
      buscarPaginas((de, ate): Pagina<Ag> => {
        let q = supabase
          .from('agendamentos')
          .select(COLUNAS_AG)
          .eq('empresa_id', empId)
          .gte('data_hora_inicio', iniDia)
          .lte('data_hora_inicio', fimDia)
          .neq('status', 'cancelado');
        if (filtro !== TODAS) q = q.eq('profissional_id', filtro);
        else if (algumas) q = q.in('profissional_id', algumas);
        return q.order('data_hora_inicio').order('id').range(de, ate);
      }),
      buscarPaginas((de, ate): Pagina<Bloqueio> => supabase
        .from('agenda_bloqueios')
        .select('id, profissional_id, titulo, data_inicio, data_fim, escopo, motivo, situacao, criado_por')
        .eq('empresa_id', empId)
        .lte('data_inicio', fimDia)
        .gte('data_fim',    iniDia)
        .order('data_inicio').order('id')
        .range(de, ate)),
      // Carga extra: falha aqui não derruba a agenda, só fica sem a continuação da véspera.
      porSemana ? Promise.resolve([] as Ag[]) : carregarContinuacoesDaVespera<Ag>(supabase, {
        empresaId: empId,
        dia: chaveDiaExibido(data),
        profissionalId: filtro === TODAS ? null : filtro,
        select: COLUNAS_AG,
      }).catch(() => [] as Ag[]),
    ]);
  }, [filtro, algumas, porSemana]);

  useEffect(() => {
    const { empresaId, filtro, chaveCarga } = consultaDia;
    if (!empresaId || !filtro) return;
    let ativo = true;
    (async () => {
      try {
        const [rows, blRows, vesperaRows] = await fetchDia(dataDoDia(chaveCarga), empresaId);
        if (!ativo) return;
        setErroDia('');
        setAgs(rows);
        setVespera(daSelecao(vesperaRows, consultaDia.algumas, v => v.profissional?.id));
        setBloqueios(blRows);
        setDiaNaTela(consultaDia);
      } catch (e) {
        if (!ativo) return;
        // Mantém a lista anterior: uma falha não pode se passar por um dia vazio.
        setErroDia(mensagemErroBanco(e as { message?: string; code?: string }, consultaDia.porSemana ? 'carregar a agenda da semana' : 'carregar a agenda do dia'));
      }
      setDiaCarregado(consultaDia);
    })();
    return () => { ativo = false; };
  }, [consultaDia, fetchDia]);

  // Horários por dia e bloqueios da grade da visão Mês (42 dias, domingo primeiro).
  const fetchMes = useCallback((mes: Date, empId: string) => {
    const grade = gradeDoMes(mes);
    const { startIso, endIso } = limitesDias(chaveDiaExibido(grade[0]), chaveDiaExibido(grade[grade.length - 1]));
    return Promise.all([
      buscarPaginas((de, ate): Pagina<AgDoMes> => {
        let q = supabase
          .from('agendamentos')
          .select(`id, data_hora_inicio, status,
            cliente:clientes!agendamentos_cliente_id_fkey(nome,telefone),
            profissional:users!agendamentos_profissional_id_fkey(nome),
            servico:servicos(id,nome,categoria,categoria_id),
            agendamento_servicos(servico_id,ordem,servico:servicos(id,nome,categoria,categoria_id))`)
          .eq('empresa_id', empId)
          .neq('status', 'cancelado')
          .gte('data_hora_inicio', startIso)
          .lte('data_hora_inicio', endIso);
        if (filtro !== TODAS) q = q.eq('profissional_id', filtro);
        else if (algumas) q = q.in('profissional_id', algumas);
        return q.order('data_hora_inicio').order('id').range(de, ate);
      }),
      buscarPaginas((de, ate): Pagina<Bloqueio> => supabase
        .from('agenda_bloqueios')
        .select('id, profissional_id, titulo, data_inicio, data_fim, escopo, motivo, situacao, criado_por')
        .eq('empresa_id', empId)
        .lte('data_inicio', endIso)
        .gte('data_fim',    startIso)
        .order('data_inicio').order('id')
        .range(de, ate)),
    ]);
  }, [filtro, algumas]);

  useEffect(() => {
    if (!empresaId || !filtro || view !== 'mes') return;
    let ativo = true;
    fetchMes(dataSel, empresaId).then(([rows, blRows]) => {
      if (!ativo) return;
      const map = new Map<string, AgDoMes[]>();
      for (const row of rows) {
        const dia = chaveDiaBRT(row.data_hora_inicio);
        map.set(dia, [...(map.get(dia) ?? []), row]);
      }
      setErroMes('');
      setAgsMes(map);
      setBloqueiosMes(blRows);
    }).catch(e => {
      if (ativo) setErroMes(mensagemErroBanco(e, 'carregar o calendário do mês'));
    });
    return () => { ativo = false; };
  }, [empresaId, filtro, view, dataSel, fetchMes, recargaMes]);

  // Bloqueios visíveis (mesmo filtro em Timeline, Semana e Mês).
  const bloqueiosDaTela = useMemo(
    () => daSelecao(bloqueiosVisiveis(bloqueios, filtro, meuUserId, podeAprovarBloqueios), algumas, b => b.profissional_id),
    [bloqueios, filtro, algumas, meuUserId, podeAprovarBloqueios],
  );
  const bloqueiosDaLista = useMemo(() => bloqueiosDoDia(bloqueiosDaTela, chaveDiaSel), [bloqueiosDaTela, chaveDiaSel]);
  const diasBloqueadosMes = useMemo(
    () => diasComBloqueio(
      daSelecao(bloqueiosVisiveis(bloqueiosMes, filtro, meuUserId, podeAprovarBloqueios), algumas, b => b.profissional_id),
      gradeDoMes(dataSel).map(chaveDiaExibido),
    ),
    [bloqueiosMes, filtro, algumas, meuUserId, podeAprovarBloqueios, dataSel],
  );
  const nomeProfissional = useCallback(
    (id: string) => profissionaisEmpresa.find(p => p.id === id)?.nome
      ?? ags.find(a => a.profissional?.id === id)?.profissional?.nome,
    [profissionaisEmpresa, ags],
  );

  // Bloqueios pendentes de aprovação (só a gestão enxerga / faz polling)
  useEffect(() => {
    if (!empresaId || !podeAprovarBloqueios) return;
    let sequencia = 0;
    async function buscarPendentes() {
      const pedido = ++sequencia;
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .select('id, profissional_id, criado_por, titulo, motivo, data_inicio, data_fim, autor:users!agenda_bloqueios_criado_por_fkey(nome)')
        .eq('empresa_id', empresaId)
        .eq('situacao', 'pendente')
        .order('data_inicio');
      if (pedido !== sequencia) return;
      if (error) {
        // Preserva a lista anterior até a próxima atualização.
        showErro('Erro ao carregar bloqueios pendentes.');
        return;
      }
      type Pendente = Omit<BloqueioPendente, 'autorNome'> & { autor: NomeRelacionado };
      setBloqueiosPendentes((data ?? []).map(({ autor, ...b }: Pendente) => ({
        ...b, autorNome: relacionado(autor)?.nome ?? 'Profissional',
      })));
    }
    void buscarPendentes();
    const tick = () => { if (document.visibilityState === 'visible') void buscarPendentes(); };
    const iv = setInterval(tick, 30_000);
    window.addEventListener('focus', tick);
    return () => {
      sequencia++;
      clearInterval(iv);
      window.removeEventListener('focus', tick);
    };
  }, [empresaId, podeAprovarBloqueios, recargaPendentes]);

  const botaoData = useDatasAgenda(dataSel, selecionarDia);

  /** Dia, semana ou mês para trás ou para a frente, conforme a visão. */
  function passarPeriodo(dir: 1 | -1) {
    selecionarDia(view === 'timeline' ? addDays(dataSel, dir) : view === 'semana' ? addDays(dataSel, 7 * dir)
      : dir > 0 ? addMonths(dataSel, 1) : subMonths(dataSel, 1));
  }

  /** "Agora": volta para hoje; já em hoje, no Dia, leva a grade ao horário atual. */
  function irParaHoje() {
    setProcurando(false);
    if (chaveDiaSel !== hojeBRT()) selecionarDia(dataDoDia(hojeBRT()));
    else if (view === 'timeline') setSinalAgora(n => n + 1);
  }

  useAtalhosAgenda({
    visao: v => { setProcurando(false); setView(v); },
    periodo: passarPeriodo,
    hoje: irParaHoje,
    buscar: () => { campoBusca.current?.focus(); campoBusca.current?.select(); },
  });

  /** Abre o formulário no horário escolhido. Sem a permissão, o formulário travaria a profissional nela mesma em silêncio: avisa em vez disso. */
  function agendarEm({ dia, hora, profId }: { dia?: string; hora?: string; profId?: string }) {
    if (profId && profId !== meuUserId && !podeOutras) {
      showErro('Você só pode agendar na sua própria agenda. Fale com a dona ou a gestora.');
      return;
    }
    if (dia) selecionarDia(dataDoDia(dia));
    setModalParams({ hora, profId });
    setModal(true);
  }

  /** "Agendar outro igual": mesmo horário e dia da semana, na primeira semana que ainda não passou. */
  function dataDaRepeticao(ag: Ag): Date {
    let d = addDays(dataDoDia(chaveDiaBRT(ag.data_hora_inicio)), 7);
    while (chaveDiaExibido(d) < hojeBRT()) d = addDays(d, 7);
    return d;
  }
  function fecharFormulario() {
    setModal(false);
    setAgEditar(null);
    setRepetir(null);
    setModalParams({});
  }

  const { mover, dialogo: perguntaMover } = useMover({
    ags: agsVisiveis,
    trocar: ag => setAgs(prev => prev.map(a => a.id === ag.id ? ag : a).sort((a, b) => instanteMs(a.data_hora_inicio) - instanteMs(b.data_hora_inicio))),
    bloqueios: bloqueiosDaTela,
    profissionais: profissionaisNaTela,
    podeAlterar: podeAlterarAg,
    podeAgendarCom: id => id === meuUserId || podeOutras,
    empresaId,
    avisar,
    avisarErro: showErro,
    recarregar: recarregarDia,
  });

  function selecionarDia(d: Date) {
    setDataSel(d);
    if (!semana.some(s => isSameDay(s, d)))
      setSemana(semanaDoDia(d));
  }

  /** Atendimento aguardando a resposta de "Cobrar taxa de cancelamento de R$ X?". */
  const [perguntaTaxa, setPerguntaTaxa] = useState<{ id: string; status: string; valor: number; clienteNome: string } | null>(null);
  const [gravandoTaxa, setGravandoTaxa] = useState(false);

  /**
   * Ponto único de mudança de status da Agenda (dropdown, detalhe e timeline chegam aqui).
   * Para cancelado/faltou com a migration 091 aplicada, o UPDATE sempre leva `cobrar_taxa_cancelamento`:
   * a escolha da pessoa quando há pergunta, ou `true` quando não há. Sem a 091 não pergunta nem envia a coluna.
   */
  async function mudarStatus(id: string, status: string) {
    const ag = ags.find(a => a.id === id);
    if (ag && !podeAlterarAg(ag)) {
      showErro(mensagemErroBanco({ code: '42501' }, 'mudar o status de agendamento de outra profissional'));
      return;
    }
    // Regra única (statusPermitidos): concluído com comanda fechada não muda por aqui.
    if (ag && !(statusPermitidos(ag.status as StatusAg, !!ag.comanda_id) ?? []).includes(status as StatusAg)) {
      showErro(ag.status === 'concluido' && ag.comanda_id ? MSG_CONCLUIDO_COM_COMANDA : 'Essa mudança de status não é permitida.');
      return;
    }
    // Cancelar, marcar falta e reabrir pedem confirmação antes de gravar — exceto quando a pergunta
    // da taxa de cancelamento aparece: ela já é a confirmação (nunca duas perguntas seguidas).
    const confirmar = ag ? precisaConfirmarStatus(ag.status as StatusAg, status as StatusAg) : null;
    const seguir = (cobrar?: boolean) => {
      if (confirmar) { setConfirmStatus({ id, status, mensagem: confirmar, cobrar }); return; }
      void aplicarStatus(id, status, cobrar);
    };
    if (status !== 'cancelado' && status !== 'faltou') { seguir(); return; }
    if (!(await colunaCobrarTaxaExiste(supabase))) { seguir(); return; }
    let pergunta = { perguntar: false, valor: 0 };
    if (empresaId && ag?.cliente) {
      try {
        const cfg = await carregarConfigTaxas(supabase, empresaId);
        pergunta = perguntaTaxaCancelamento(cfg.cancelamento, status, ag.cliente.id, ag.valor);
      } catch (e) {
        showErro(mensagemErroBanco({ message: (e as Error).message }, 'ler a configuração da taxa de cancelamento'));
        return;
      }
    }
    if (pergunta.perguntar) {
      setPerguntaTaxa({ id, status, valor: pergunta.valor, clienteNome: ag?.cliente?.nome ?? '' });
      return;
    }
    seguir(true);
  }

  /** Troca de status aguardando o "sim" do ConfirmDialog (`precisaConfirmarStatus`). */
  const [confirmStatus, setConfirmStatus] = useState<{ id: string; status: string; mensagem: string; cobrar?: boolean } | null>(null);

  async function responderPerguntaTaxa(cobrar: boolean) {
    if (!perguntaTaxa) return;
    setGravandoTaxa(true);
    await aplicarStatus(perguntaTaxa.id, perguntaTaxa.status, cobrar);
    setGravandoTaxa(false);
    setPerguntaTaxa(null);
  }

  async function aplicarStatus(id: string, status: string, cobrarTaxaCancelamento?: boolean) {
    // Salva o status original ANTES de atualizar (necessário para revert)
    const ag = ags.find(a => a.id === id);
    const statusOriginal = ag?.status ?? '';
    // Otimista: atualiza local imediatamente
    setAgs(prev => prev.map(a => a.id === id ? { ...a, status } : a));
    // .select('id') + guarda de 0 linhas: RLS recusando UPDATE devolve sucesso sem linha.
    const { data: rows, error } = await supabase
      .from('agendamentos')
      .update(cobrarTaxaCancelamento === undefined ? { status } : { status, cobrar_taxa_cancelamento: cobrarTaxaCancelamento })
      .eq('id', id)
      .select('id');
    if (error || !rows || rows.length === 0) {
      setAgs(prev => prev.map(a => a.id === id ? { ...a, status: statusOriginal } : a));
      showErro(mensagemErroBanco(error ?? { code: '42501' }, 'mudar o status deste agendamento'));
      return;
    }
    recarregarMes();
    if (status === 'concluido' && ag?.cliente) {
      setAvaliacaoAg({
        agId: id,
        clienteNome: ag.cliente.nome,
        clienteId: ag.cliente.id,
      });
    }
  }

  /** Recarrega o calendário (só na visão Mês) depois de mexer num bloqueio ou na situação de um atendimento. */
  function recarregarMes() {
    if (empresaId && view === 'mes') setRecargaMes(n => n + 1);
  }

  function descricaoRemocao(b: Bloqueio) {
    const alvo = b.escopo === 'geral' ? 'Toda a agenda'
      : (profissionaisEmpresa.find(p => p.id === b.profissional_id)?.nome ?? 'Profissional');
    const intervalo = `${rotuloDataHoraBRT(b.data_inicio)}–${horaBRT(b.data_fim)}`;
    const pend = b.situacao === 'pendente' ? ' Este pedido ainda aguarda aprovação.' : '';
    return `${alvo} · ${motivoBloqueioLabel(b.motivo)} · ${intervalo}.${pend}`;
  }

  /** Remove um bloqueio. `.select('id')` + guarda de zero linhas transforma um bloqueio de RLS em mensagem visível, restaurando a lista otimista. */
  async function deletarBloqueio(id: string) {
    const anterior = bloqueios;
    setBloqueios(prev => prev.filter(b => b.id !== id));
    const { data: rows, error } = await supabase
      .from('agenda_bloqueios').delete().eq('id', id).select('id');
    if (error || !rows || rows.length === 0) {
      setBloqueios(anterior);
      showErro(error?.message ?? 'Sem permissão para remover este bloqueio.');
      return;
    }
    setBloqueiosPendentes(prev => prev.filter(b => b.id !== id));
    recarregarMes();
  }

  /** Aprova um pedido de bloqueio pendente. `.select('id')` + guarda de zero linhas para não engolir bloqueio de RLS. */
  async function aprovarBloqueio(id: string) {
    const { data: rows, error } = await supabase
      .from('agenda_bloqueios')
      .update({ situacao: 'aprovado', revisado_por: meuUserId, revisado_em: new Date().toISOString() })
      .eq('id', id)
      .select('id');
    if (error || !rows || rows.length === 0) {
      showErro(error?.message ?? 'Sem permissão para aprovar.');
      return;
    }
    setBloqueiosPendentes(prev => prev.filter(b => b.id !== id));
    if (empresaId) recarregarDia();
    recarregarMes();
  }

  /** Recusa um pedido de bloqueio pendente apagando a linha. Mesma guarda de zero linhas do aprovar. */
  async function recusarBloqueio(id: string) {
    const { data: rows, error } = await supabase
      .from('agenda_bloqueios')
      .delete()
      .eq('id', id)
      .select('id');
    if (error || !rows || rows.length === 0) {
      showErro(error?.message ?? 'Sem permissão para recusar.');
      return;
    }
    setBloqueiosPendentes(prev => prev.filter(b => b.id !== id));
    if (empresaId) recarregarDia();
    recarregarMes();
  }

  const termoBusca = busca.trim();
  function mudarBusca(v: string) {
    setBusca(v);
    if (!v.trim()) setProcurando(false);
  }
  /** Mostrando a busca na agenda inteira no lugar da grade. */
  const achados = procurando && termoBusca !== '';
  const contagem = agendadas.resumo?.[view === 'mes' ? 'mes' : porSemana ? 'semana' : 'dia'];
  const marcados = contagem?.horarios;
  const fotoDe = (id?: string) => profissionaisEmpresa.find(p => p.id === id)?.foto_url;
  const agsMesDaBusca = termoBusca
    ? new Map([...agsMes].map(([dia, itens]) => [dia, filtrarPorBusca(itens, termoBusca, camposDaBusca)]))
    : agsMes;
  const rotuloPeriodo = view === 'mes' ? format(dataSel, 'MMMM yyyy', { locale: ptBR }).replace(/^./, c => c.toUpperCase())
    : porSemana ? `${format(semana[0], isSameMonth(semana[0], semana[6]) ? 'd' : "d 'de' MMM", { locale: ptBR })} a ${format(semana[6], "d 'de' MMM", { locale: ptBR })}`
    : `${DIAS_SEMANA_ABREV[dataSel.getDay()]}, ${format(dataSel, "d 'de' MMM", { locale: ptBR })}`;
  const contagens = (
    <ClientesAgendadasFaixa
      resumo={agendadas.resumo} carregando={agendadas.carregando} erro={agendadas.erro}
      rotuloSemana="na semana"
      rotuloMes={`em ${format(dataSel, 'MMMM', { locale: ptBR })}`}
    />
  );

  return (
    <div className="bm-page">
      <Suspense fallback={null}>
        <ParametroDeEntrada parametro="novo" pronto={!!empresaId && !!meuUserId && !!filtroProfissional}
          abrir={valor => {
            if (valor !== '1' || modal || agEditar || repetir) return;
            setModalParams({});
            setModal(true);
          }} />
        {/* "Agendar retorno" da Comanda: abre o formulário com o atendimento como modelo. */}
        <ParametroDeEntrada parametro="repetir" pronto={!!empresaId && !!meuUserId && !!filtroProfissional}
          abrir={async id => {
            const { data, error } = await supabase.from('agendamentos').select(COLUNAS_AG).eq('empresa_id', empresaId!).eq('id', id).maybeSingle();
            if (data) setRepetir(data as unknown as Ag);
            else showErro(error ? mensagemErroBanco(error, 'abrir o atendimento') : 'Este atendimento não está disponível para repetir.');
          }} />
        {/* "Abrir agenda" do calendário do Financeiro: vai para o dia pedido. */}
        <ParametroDeEntrada parametro="dia" pronto={!!empresaId && !!meuUserId && !!filtroProfissional}
          abrir={dia => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(dataDoDia(dia).getTime())) return;
            setView('timeline'); selecionarDia(dataDoDia(dia));
          }} />
        {/* "Agenda" na Equipe: só a agenda daquela pessoa. */}
        <ParametroDeEntrada parametro="profissional" pronto={!!empresaId && !!meuUserId && !!filtroProfissional && profissionaisEmpresa.length > 0}
          abrir={id => { if (profissionaisEmpresa.some(p => p.id === id)) mudarSelecao([id]); }} />
        {/* Toque no aviso do horário: vai ao dia e abre o atendimento, com a observação da cliente. */}
        <ParametroDeEntrada parametro="atendimento" pronto={!!empresaId && !!meuUserId && !!filtroProfissional}
          abrir={async id => {
            const { data, error } = await supabase.from('agendamentos').select('id,status,data_hora_inicio,profissional_id').eq('empresa_id', empresaId!).eq('id', id).maybeSingle();
            if (!data) { showErro(error ? mensagemErroBanco(error, 'abrir o atendimento') : 'Este atendimento não existe mais.'); return; }
            if (data.status === 'cancelado') { showErro('Este atendimento foi cancelado.'); return; }
            if (filtro !== TODAS && filtro !== data.profissional_id) mudarSelecao(null);
            else if (algumas && !algumas.includes(data.profissional_id)) mudarSelecao(null);
            setAbrirId(id); setView('timeline'); selecionarDia(dataDoDia(chaveDiaBRT(data.data_hora_inicio)));
          }} />
      </Suspense>
      {/* Toast de erro */}
      {toastErro && (
        <div role="alert" className="bm-entra-aviso-topo fixed top-[calc(24px+var(--bm-topo-seguro))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-red text-on-solid px-5 py-3 rounded-2xl shadow-lg font-semibold text-sm pointer-events-none">
          {toastErro}
        </div>
      )}

      {erroDia && (
        <div role="alert" className="mb-4 rounded-xl bg-red-soft text-red text-sm font-semibold px-4 py-3">
          {erroDia} Os dados abaixo podem estar desatualizados.
        </div>
      )}

      {/* Header (padrão do dono, 2026-12): título; Exportar e olho no canto; ações, "Novo" por último. */}
      <CabecalhoTela
        className="bm-cab-linha"
        titulo="Agenda"
        apoio={marcados === undefined ? ' ' : `${marcados} ${marcados === 1 ? 'horário marcado' : 'horários marcados'} ${
          view === 'mes' ? 'no mês' : porSemana ? 'na semana' : chaveDiaSel === hojeBRT() ? 'hoje' : 'neste dia'}`}
        acoesTopo={
          <ExportButton
            disabled={loading || !!erroDia}
            variant="icone"
            definicao={porSemana ? definicaoAgenda(semanaAgendadas.startDate, semanaAgendadas.endDate) : definicaoAgenda(format(dataSel, 'yyyy-MM-dd'))}
            getLinhas={() => agsDaTela.map(a => ({ inicio: a.data_hora_inicio, cliente: a.cliente?.nome ?? null, servico: a.servico?.nome ?? null, profissional: a.profissional?.nome ?? null, valor: a.valor, status: STATUS[a.status]?.label ?? a.status }))}
          />
        }
      >
        <div className="ag-acoes">
          {podeAprovarBloqueios && (
            <PendentesBloqueioBtn
              pendentes={bloqueiosPendentes}
              onAprovar={aprovarBloqueio}
              onRecusar={recusarBloqueio}
            />
          )}
          <button type="button" onClick={() => setModalBloq(true)}
            className="press flex items-center gap-1.5 px-3 h-10 rounded-lg text-sm font-semibold border transition hover:brightness-[0.97]"
            // Levemente vermelho (pedido do dono, 2026-12): fundo rosado e texto rosa.
            style={{ color: 'var(--color-rose)', background: 'var(--color-rose-soft)', borderColor: 'color-mix(in srgb, var(--color-rose) 30%, transparent)' }}
            title="Bloquear horário">
            <Ban size={15} strokeWidth={2}/><span>Bloquear</span>
          </button>
          <BotaoCriar rotulo="Agendar" onClick={() => agendarEm({})}/>
        </div>
      </CabecalhoTela>

      {/* Visão, período, profissionais e busca */}
      {/* Dia = grade com uma coluna por profissional; Semana = um dia por coluna, uma faixa por profissional; Mês = calendário. */}
      <div className="ag-barra">
        <div className="ag-visao" role="group" aria-label="Visão da agenda">
          {([
            { key: 'timeline', label: 'Dia'    },
            { key: 'semana',   label: 'Semana' },
            { key: 'mes',      label: 'Mês'    },
          ] as const).map(({ key, label }) => (
            <button key={key} type="button" onClick={() => { setProcurando(false); setView(key); }} aria-pressed={view === key}>{label}</button>
          ))}
        </div>
        <SeletorPeriodo dia={chaveDiaSel} rotulo={rotuloPeriodo}
          periodo={view === 'mes' ? 'mês' : porSemana ? 'semana' : 'dia'}
          aoPassar={passarPeriodo} aoEscolher={d => selecionarDia(dataDoDia(d))}/>
        <BotaoHoje noDia={view === 'timeline' && chaveDiaSel === hojeBRT()} onClick={irParaHoje}/>
        {ehGestao && profissionaisEmpresa.length > 1 && (
          <div className="ag-equipe">
            <SeletorProfissionais profissionais={profissionaisEmpresa} selecao={selecao} padraoId={meuUserId} onMudar={mudarSelecao}/>
          </div>
        )}
        <form role="search" className="ag-busca" onSubmit={e => { e.preventDefault(); if (termoBusca) setProcurando(true); }}
          onKeyDown={e => {
            if (e.key !== 'Escape' || !busca) return;
            e.preventDefault();
            mudarBusca('');
          }}>
          <BarraBusca valor={busca} onChange={mudarBusca} placeholder="Buscar na agenda"
            ariaLabel="Buscar cliente, serviço ou profissional na agenda" campoRef={campoBusca} atalho="/"/>
        </form>
      </div>

      {termoBusca && !procurando && (
        <p className="ag-achou" role="status">
          {agsDaLista.length === 0 ? 'Nenhum horário' : agsDaLista.length === 1 ? '1 horário' : `${agsDaLista.length} horários`} com “{termoBusca}” {porSemana ? 'nesta semana' : chaveDiaSel === hojeBRT() ? 'hoje' : 'neste dia'}.{' '}
          <button type="button" onClick={() => setProcurando(true)}>Procurar na agenda inteira</button>
        </p>
      )}

      {/* Dias da semana aberta: no Dia sempre; na Semana só no celular, que mostra um dia por vez */}
      {!achados && view !== 'mes' && (
        <FaixaSemana dias={semana} diaSel={chaveDiaSel} porDia={agendadas.resumo?.porDia}
          profissionais={filtro === TODAS ? profissionaisNaTela.length : 1} botaoData={botaoData}
          onEscolher={selecionarDia} className={porSemana ? 'so-celular' : ''}/>
      )}

      {achados ? (
        <AchadosAgenda termo={termoBusca} empresaId={empresaId ?? ''} profissionais={profissionaisEmpresa}
          profIds={algumas ?? (filtro === TODAS ? null : [filtro])} categorias={categoriasCustom}
          onAbrir={(dia, id) => { mudarBusca(''); setAbrirId(id); setView('timeline'); selecionarDia(dataDoDia(dia)); }}
          onVoltar={() => mudarBusca('')}/>
      ) : view === 'semana' ? (
        <>
        {contagens}
        <SemanaView
          ags={agsDaLista}
          bloqueios={bloqueiosDaTela}
          dias={semana}
          diaSel={chaveDiaSel}
          profissionais={profissionaisNaTela}
          filtro={filtro}
          loading={carregando}
          buscando={termoBusca !== ''}
          corDe={ag => corDoAg(ag, categoriasCustom)}
          servicosDe={nomesServicosDoAg}
          podeEditar={b => podeEditarBloqueio(b, podeAprovarBloqueios, meuUserId)}
          onAbrir={ag => setAgSemanaId(ag.id)}
          onEditarBloqueio={setBloqueioEditar}
          onAbrirDia={d => { selecionarDia(d); setView('timeline'); }}
          onAgendar={agendarEm}
          mover={mover}
          podeMover={mover.podeMover}
          onTecla={(e, ag) => mover.teclar(e, ag.id, [], null)}
        />
        </>
      ) : view === 'timeline' ? (
        <TimelineView
          key={chaveDiaSel}
          ags={agsDaTela}
          vespera={vespera}
          bloqueios={bloqueiosDaLista}
          profissionaisEmpresa={profissionaisNaTela}
          filtro={filtro}
          loading={carregando}
          empresaId={empresaId ?? ''}
          categoriasCustom={categoriasCustom}
          onStatus={mudarStatus}
          dataSel={dataSel}
          onEditar={setAgEditar}
          onRepetir={setRepetir}
          onNovo={agendarEm}
          onEditarBloqueio={setBloqueioEditar}
          onPedirRemoverBloqueio={setBloqueioParaRemover}
          onAvisoBloqueio={showErro}
          meuUserId={meuUserId}
          podeAlterar={podeAlterarAg}
          mover={mover}
          busca={busca}
          abrirId={abrirId}
          onAberto={() => setAbrirId(null)}
          sinalAgora={sinalAgora}
          apoio={contagens}
        />
      ) : (
        <>
          {contagens}
          {/* Mês: calendário e, ao lado (embaixo em telas estreitas), a lista do dia escolhido */}
          {erroMes && (
            <div role="alert" className="mb-3 rounded-xl bg-red-soft text-red text-xs font-semibold px-3 py-2">
              {erroMes} As marcas do calendário podem estar incompletas.
            </div>
          )}
          <div className="mes-partes">
            <MesView mes={dataSel} agsPorDia={agsMesDaBusca} diasBloqueados={diasBloqueadosMes} diaSel={dataSel}
              corDe={a => corDoAg(a, categoriasCustom)} onDiaClick={selecionarDia}
              onAbrirDia={d => { selecionarDia(d); setView('timeline'); }}/>
            <ListaDia ags={agsDaLista} bloqueios={bloqueiosDaLista} loading={carregando} dataSel={dataSel} empresaId={empresaId ?? ''} onNovo={() => agendarEm({})} onStatus={mudarStatus} onEditar={setAgEditar} onRepetir={setRepetir} onAbrirDia={() => setView('timeline')} fotoDe={fotoDe} podeAlterar={podeAlterarAg} nomeProfissional={nomeProfissional} meuUserId={meuUserId} podeAprovar={podeAprovarBloqueios} onEditarBloqueio={setBloqueioEditar} onPedirRemoverBloqueio={setBloqueioParaRemover} categoriasCustom={categoriasCustom}/>
          </div>
        </>
      )}

      {/* Modal novo/editar agendamento */}
      {(modal || agEditar || repetir) && empresaId && (
        <NovoAgModal
          data={agEditar ? parseISO(agEditar.data_hora_inicio) : repetir ? dataDaRepeticao(repetir) : dataSel}
          empresaId={empresaId}
          horaInicial={repetir ? horaBRT(repetir.data_hora_inicio) : modalParams.hora}
          profIdInicial={modalParams.profId}
          meuUserId={meuUserId}
          onClose={fecharFormulario}
          onSalvo={dia => {
            fecharFormulario();
            if (!isSameDay(dia, dataSel)) {
              const mesmoMes = isSameMonth(dia, dataSel);
              selecionarDia(dia);
              // A mesma semana não troca a chave da consulta. Nos demais casos o efeito recarrega.
              if (porSemana && semana.some(d => isSameDay(d, dia))) recarregarDia();
              if (mesmoMes) recarregarMes();
            } else {
              recarregarDia();
              recarregarMes();
            }
          }}
          onExcluido={() => {
            fecharFormulario();
            recarregarDia();
            recarregarMes();
          }}
          agEditar={agEditar ?? undefined}
          base={repetir ?? undefined}
        />
      )}

      {perguntaMover}
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>

      {perguntaTaxa && (
        <PerguntaTaxaCancelamentoModal
          valor={perguntaTaxa.valor}
          clienteNome={perguntaTaxa.clienteNome}
          loading={gravandoTaxa}
          onCobrar={() => responderPerguntaTaxa(true)}
          onNaoCobrar={() => responderPerguntaTaxa(false)}
          onFechar={() => setPerguntaTaxa(null)}
        />
      )}

      {/* Confirmação de cancelar, marcar falta ou reabrir (precisaConfirmarStatus) */}
      {confirmStatus && (() => {
        const c = confirmStatus;
        const ag = ags.find(a => a.id === c.id);
        const reabrir = c.mensagem === MSG_REABRIR;
        const quem = [ag?.cliente?.nome, ag ? horaBRT(ag.data_hora_inicio) : null].filter(Boolean).join(' · ');
        return (
          <ConfirmDialog
            open
            variant={reabrir ? 'warning' : 'danger'}
            title={c.mensagem}
            message={quem ? `${quem}.` : 'Confirme a mudança de status.'}
            confirmLabel={reabrir ? 'Reabrir' : c.status === 'faltou' ? 'Marcar falta' : 'Cancelar atendimento'}
            cancelLabel="Voltar"
            onConfirm={() => { setConfirmStatus(null); void aplicarStatus(c.id, c.status, c.cobrar); }}
            onCancel={() => setConfirmStatus(null)}
          />
        );
      })()}

      {/* Confirmação ao remover bloqueio pela Timeline */}
      {bloqueioParaRemover && (
        <ConfirmDialog
          open
          variant="danger"
          title="Remover bloqueio?"
          message={descricaoRemocao(bloqueioParaRemover)}
          confirmLabel="Remover"
          onConfirm={() => { deletarBloqueio(bloqueioParaRemover.id); setBloqueioParaRemover(null); }}
          onCancel={() => setBloqueioParaRemover(null)}
        />
      )}

      {/* Modal de bloqueio */}
      {modalBloq && empresaId && (
        <NovoBloqueioModal
          data={dataSel}
          empresaId={empresaId}
          meuUserId={meuUserId}
          meuNome={membrosAtivos.find(m => m.id === meuUserId)?.nome ?? 'Você'}
          membros={membrosAtivos}
          onClose={() => setModalBloq(false)}
          onSalvo={b => {
            setBloqueios(prev => [...prev, b]);
            setModalBloq(false);
            recarregarMes();
            if (b.situacao === 'pendente') avisar('Pedido de bloqueio enviado para aprovação.');
          }}
        />
      )}

      {/* Editar bloqueio (Dia, Semana e Mês) */}
      {bloqueioEditar && empresaId && (
        <NovoBloqueioModal
          key={bloqueioEditar.id}
          data={dataSel}
          empresaId={empresaId}
          meuUserId={meuUserId}
          meuNome={membrosAtivos.find(m => m.id === meuUserId)?.nome ?? 'Você'}
          membros={membrosAtivos.some(m => m.id === bloqueioEditar.profissional_id) || !bloqueioEditar.profissional_id
            ? membrosAtivos
            : [...membrosAtivos, { id: bloqueioEditar.profissional_id, nome: nomeProfissional(bloqueioEditar.profissional_id) ?? 'Profissional desativada' }]}
          bloqueio={bloqueioEditar}
          onClose={() => setBloqueioEditar(null)}
          onRemover={() => { setBloqueioParaRemover(bloqueioEditar); setBloqueioEditar(null); }}
          onSalvo={b => {
            setBloqueioEditar(null);
            setBloqueios(prev => prev.map(x => x.id === b.id ? b : x));
            // Mudou de dia: a tela acompanha o bloqueio (senão ele sumiria sem explicação).
            const antes = chaveDiaBRT(bloqueioEditar.data_inicio);
            const depois = chaveDiaBRT(b.data_inicio);
            if (depois !== antes) selecionarDia(dataDoDia(depois));
            else recarregarDia();
            recarregarMes();
            if (podeAprovarBloqueios) setRecargaPendentes(n => n + 1);
          }}
        />
      )}

      {/* Detalhes do atendimento aberto na Semana */}
      {(() => {
        const ag = view === 'semana' && agSemanaId ? agsVisiveis.find(a => a.id === agSemanaId) : undefined;
        return ag && (
          <DetalheEmGaveta ag={ag} empresaId={empresaId ?? ''} foto={fotoDe(ag.profissional?.id)} podeAlterar={podeAlterarAg(ag)}
            onStatus={mudarStatus} onEditar={setAgEditar} onRepetir={setRepetir} onClose={() => setAgSemanaId(null)}/>
        );
      })()}

      {/* Modal de avaliação pós-atendimento */}
      {avaliacaoAg && empresaId && (
        <AvaliacaoModal
          clienteNome={avaliacaoAg.clienteNome}
          onClose={() => setAvaliacaoAg(null)}
          onSalvar={async (nota, comentario) => {
            // O banco preenche a profissional a partir do atendimento; o erro volta para o modal.
            await salvarAvaliacao(supabase, {
              empresaId, agendamentoId: avaliacaoAg.agId, clienteId: avaliacaoAg.clienteId, nota, comentario,
            });
            setAvaliacaoAg(null);
          }}
        />
      )}
    </div>
  );
}

// ── Modal de Avaliação ─────────────────────────────────────────

function AvaliacaoModal({ clienteNome, onClose, onSalvar }: {
  clienteNome: string;
  onClose: () => void;
  onSalvar: (nota: number, comentario: string) => Promise<void>;
}) {
  useScrollLock();
  const [nota,       setNota]       = useState(0);
  const [hover,      setHover]      = useState(0);
  const [comentario, setComentario] = useState('');
  const [salvando,   setSalvando]   = useState(false);

  const [erro, setErro] = useState('');

  async function salvar() {
    if (nota === 0) return;
    setSalvando(true); setErro('');
    try {
      await onSalvar(nota, comentario);
    } catch (e) {
      setErro((e as Error).message || 'Não foi possível salvar a avaliação.');
      setSalvando(false);
    }
  }

  const estrelaAtiva = hover || nota;

  return (
    <ModalTeclado aria-label="Avaliar atendimento" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm p-6 flex flex-col gap-5"
        style={{ animation: 'bm-pop var(--bm-dur-estado) var(--bm-curva-chegada) backwards' }}>

        <button type="button" aria-label="Fechar avaliação" onClick={onClose} className="absolute top-4 right-4 w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3">
          <X size={15}/>
        </button>

        <div className="text-center">
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 500, color: 'var(--color-ink3)', marginBottom: 4 }}>
            Atendimento concluído
          </p>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 20, fontWeight: 600, color: 'var(--color-ink)' }}>
            Como foi com {clienteNome.split(' ')[0]}?
          </h2>
        </div>

        <div className="flex justify-center gap-2">
          {[1, 2, 3, 4, 5].map(i => (
            <button key={i} type="button" aria-label={i + (i === 1 ? ' estrela' : ' estrelas')} aria-pressed={nota === i}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(0)}
              onClick={() => setNota(i)}
              className="transition-transform hover:scale-110 active:scale-95">
              <Star
                size={36}
                strokeWidth={1.5}
                fill={i <= estrelaAtiva ? 'var(--color-amber)' : 'none'}
                style={{ color: i <= estrelaAtiva ? 'var(--color-amber)' : 'var(--color-border)' }}
              />
            </button>
          ))}
        </div>

        {nota > 0 && (
          <div>
            <textarea
              aria-label="Comentário opcional"
              value={comentario}
              onChange={e => setComentario(e.target.value)}
              placeholder="Comentário opcional..."
              rows={2}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"
            />
          </div>
        )}

        {erro && <p className="text-xs font-semibold text-red text-center">{erro}</p>}

        <div className="flex gap-3">
          <button onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
            Pular
          </button>
          <button onClick={salvar} disabled={nota === 0 || salvando}
            className="flex-1 h-10 rounded-xl text-on-solid text-sm font-bold transition disabled:opacity-40"
            style={{ background: 'var(--color-amber)', boxShadow: '0 4px 14px rgba(166,90,27,0.25)' }}>
            {salvando ? 'Salvando...' : 'Salvar avaliação'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}
