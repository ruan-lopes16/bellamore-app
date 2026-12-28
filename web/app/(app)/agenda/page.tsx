'use client';

/**
 * @file agenda/page.tsx
 * Agenda interativa com visão semanal e mensal.
 *
 * ## Componentes internos
 * - `AgCard`        — card de agendamento com dropdown de status
 * - `NovoAgModal`   — modal de criação/edição de agendamento
 * - `ListaDia`      — lista de agendamentos (e bloqueios) do dia selecionado
 * - `TimelineView`  — grade por hora; em "Todas as profissionais", uma coluna por profissional
 *
 * ## Arquivos ao lado
 * - `visoes.ts`          — regras puras: janela do dia, posições, filtro "todas", semana/mês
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
 * - `fetchMes()`: busca contagem por dia para o calendário mensal (só quando view = 'mes')
 */

import { SkGradeAgenda } from './loading';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Suspense, useState, useEffect, useEffectEvent, useCallback, useMemo, useRef } from 'react';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { Retrato } from '@/components/Retrato';
import { createPortal } from 'react-dom';
import {
  format, addDays, addMonths, subMonths,
  isSameDay, addMinutes, parseISO,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  ChevronLeft, ChevronRight, Plus, Clock, User, X,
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
import { useDatasAgenda, useHorariosAgenda } from './teclado';
import { ModalTeclado } from '@/components/ModalTeclado';
import { SeletorProfissionais } from './SeletorProfissionais';
import { maskPhone } from '@/lib/masks';
import { avancarComEnter } from '@/lib/formNav';
import {
  type CategoriaServico, type CategoriaCustom,
  resolverCategoriaServico, bgDaCor,
} from '@shared/categorias';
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
import { chaveDiaBRT, chaveDiaExibido, hojeBRT, horaBRT, limitesDias, rotuloDataHoraBRT } from '@shared/periodos';
import {
  calcularPacotesAtivosCliente, pacotesDoAtendimento, pacoteCobreAtendimento, AVISO_PACOTE_PARCIAL, AVISO_PACOTE_FORA_DA_DATA,
  MOTIVO_SALVAR_PACOTE_PARCIAL, type PacoteClienteOpt,
} from '@shared/pacotes';
import { carregarCandidatosVinculo } from '@shared/pacotes-consultas';
import { VenderPacoteModal } from '@/components/pacotes/VenderPacoteModal';
import { avisoVendaPacoteAgenda, type ResultadoVendaPacote } from '@shared/pacotes-venda';
import {
  TL_HOUR_H, alturaDaJanela, bloqueiosDoDia, bloqueiosVisiveis, buscarPaginas,
  diasComBloqueio, filtroEfetivo, gradeDoMes, horaDoClique,
  posicaoNaTimeline, semanaDoDia, topoAgora,
} from './visoes';
import { MesView } from './MesView';
import { BloqueiosDoDia } from './BloqueiosDoDia';
import { DetalheAtendimento, ClientesAgendadasFaixa, useDetalheComanda } from './DetalheAtendimento';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { carregarResumoAgendadas, limitesSemanaDe, type ResumoAgendadas } from '@shared/clientes-agendadas';
import { filtrarPorBusca } from '@shared/busca';
import { SucessoCheck } from '@/components/SucessoCheck';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

/** Contrato das projeções paginadas da Agenda antes de chamar a rotina de paginação. */
type Pagina<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

type AgServicoRef = { id: string; nome: string; categoria: CategoriaServico | null; categoria_id?: string | null };
type AgServico = { servico_id: string; servico: AgServicoRef | null; valor: number; duracao_minutos: number; ordem: number };
type Ag = {
  id: string; data_hora_inicio: string; data_hora_fim: string;
  status: string; valor: number; observacao?: string;
  pacote_cliente_id?: string | null;
  comanda_id?: string | null;
  /** Coluna da linha (vem do `*` do fetchDia). */
  profissional_id?: string | null;
  /** Parte do desconto da comanda (090); só vem quando a coluna existe. */
  desconto_rateado?: number | string | null;
  cliente: { id: string; nome: string; telefone?: string } | null;
  profissional: { id: string; nome: string } | null;
  servico: (AgServicoRef & { duracao_minutos: number }) | null;
  agendamento_servicos: AgServico[];
};

/** Cor/fundo/label de uma chave de categoria resolvida (built-in ou id de personalizada). */
function infoCategoria(chave: string, customs: CategoriaCustom[]): { cor: string; bg: string; label: string } {
  const c = customs.find(x => x.id === chave);
  if (c) return { cor: c.cor, bg: bgDaCor(c.cor), label: c.nome };
  const r = resolverCategoriaServico(chave, null, []);
  return { cor: r.cor, bg: r.bg, label: r.label };
}

/** Chaves de categoria distintas dos serviços de um agendamento (agendamento_servicos, com fallback pro serviço legado único). Serviços sem categoria não entram. */
function categoriasDoAg(ag: Ag, customs: CategoriaCustom[]): string[] {
  const servs = (ag.agendamento_servicos ?? []).length > 0
    ? ag.agendamento_servicos.map(s => s.servico)
    : [ag.servico];
  const chaves = servs
    .filter((s): s is AgServicoRef => !!s && (s.categoria != null || s.categoria_id != null))
    .map(s => resolverCategoriaServico(s.categoria, s.categoria_id, customs).chave);
  return Array.from(new Set(chaves));
}
/** Cor do atendimento na agenda: a da categoria do 1º serviço (sem categoria = "outros"). */
function corDoAg(ag: Ag, customs: CategoriaCustom[]): string {
  return infoCategoria(categoriasDoAg(ag, customs)[0] ?? 'outros', customs).cor;
}
/** Mistura a cor com transparência (funciona com hex, rgb ou var()). */
function suave(cor: string, pct: number): string {
  return `color-mix(in srgb, ${cor} ${pct}%, transparent)`;
}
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
type Bloqueio   = {
  id: string;
  profissional_id: string | null;
  titulo: string;
  data_inicio: string;
  data_fim: string;
  escopo: 'profissional' | 'geral';
  motivo: string | null;
  situacao: 'aprovado' | 'pendente';
  criado_por: string | null;
};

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

const STATUS: Record<string, { label: string; bg: string; text: string; bdr: string }> = {
  agendado:   { label: 'Agendado',   bg: 'bg-bg2',          text: 'text-text-2',  bdr: 'rgba(76,66,96,0.30)'    },
  confirmado: { label: 'Confirmado', bg: 'bg-primary-soft', text: 'text-primary', bdr: 'rgba(44,23,80,0.25)'    },
  concluido:  { label: 'Concluído',  bg: 'bg-green-soft',   text: 'text-green',   bdr: 'rgba(21,122,91,0.35)'   },
  cancelado:  { label: 'Cancelado',  bg: 'bg-red-soft',     text: 'text-red',     bdr: 'rgba(201,82,127,0.35)'  },
  faltou:     { label: 'Faltou',     bg: 'bg-red-soft',     text: 'text-red',     bdr: 'rgba(201,82,127,0.35)'  },
};
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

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

/** Nomes de todos os serviços de um agendamento, unidos por " + " (fallback: serviço legado). */
function nomesServicosDoAg(ag: { agendamento_servicos?: { ordem: number; servico?: { nome?: string | null } | null }[]; servico?: { nome?: string | null } | null }): string {
  const multi = ag.agendamento_servicos ?? [];
  if (multi.length > 0) {
    return [...multi].sort((a, b) => a.ordem - b.ordem).map(s => s.servico?.nome).filter(Boolean).join(' + ') || '—';
  }
  return ag.servico?.nome ?? '—';
}

// ── Card de agendamento ───────────────────────────────────────

/** Cor do texto de cada status no seletor. As opções vêm de `statusPermitidos` (regra única com o app). */
const STATUS_COR: Record<StatusAg, string> = {
  agendado: 'text-text-2', confirmado: 'text-primary', concluido: 'text-green', cancelado: 'text-red', faltou: 'text-red',
};

function AgCard({ ag, onStatus, onEditar: onEditarProp, onDetalhes, statusInline = false, somenteLeitura = false, cor }: {
  ag: Ag;
  /** Cor da categoria do serviço (barra à esquerda). */
  cor?: string;
  onStatus: (id: string, s: string) => void;
  onEditar?: (ag: Ag) => void;
  /** Abre o detalhe (contatos, comanda e pagamentos). Ausente dentro do próprio detalhe. */
  onDetalhes?: (ag: Ag) => void;
  /** No modal mobile de Detalhes: mostra o status como lista embutida em vez de dropdown flutuante (que era cortado). */
  statusInline?: boolean;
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
                  <Pencil size={11} strokeWidth={2.5}/>
                </button>
              )}
              {/* Badge de status — dropdown no desktop, estático no modo inline ou somente leitura */}
              {statusInline || somenteLeitura || opcoesStatus.length === 0 ? (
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
            <span className="flex items-center gap-1 tabular-nums"><Clock size={11} strokeWidth={2}/>{inicio}–{fim}</span>
            {ag.profissional && <span className="flex items-center gap-1"><User size={10} strokeWidth={2}/>{ag.profissional.nome.split(' ')[0]}</span>}
            <span className="ml-auto font-semibold text-text-2 tabular-nums">{fmtBRL(ag.valor)}</span>
          </div>
          {onDetalhes && (
            <button type="button" onClick={() => onDetalhes(ag)}
              className="mt-2 text-[12.5px] font-semibold text-primary hover:underline">
              Ver detalhes
            </button>
          )}
          {!somenteLeitura && (statusInline || opcoesStatus.length === 0) && (
            <div className="mt-3 pt-3 border-t border-border">
              {opcoesStatus.length === 0 ? (
                travadoPelaComanda && (
                  <p className="text-xs text-text-3">{MSG_CONCLUIDO_COM_COMANDA}</p>
                )
              ) : (
                <>
                  <p className="text-[12px] font-medium text-text-3 mb-1.5">Mudar status</p>
                  <div className="flex flex-wrap gap-1.5">
                    {opcoesStatus.map(key => (
                      <button key={key} type="button" onClick={() => selecionarStatus(key)}
                        className={`px-3 h-8 rounded-md text-[12.5px] font-semibold border transition flex items-center gap-2 border-border bg-surface hover:bg-bg ${STATUS_COR[key]}`}>
                        {STATUS[key].label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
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
/** Valor em reais no formato do campo ("150,00"). */
const valorCampo = (n: number) => n.toFixed(2).replace('.', ',');
type ConflitoDet  = { inicio: string; fim: string; cliente: string; servico: string };

function NovoAgModal({
  data, empresaId, onClose, onSalvo, agEditar, horaInicial, profIdInicial, meuUserId, onExcluido,
}: {
  data: Date; empresaId: string;
  onClose: () => void; onSalvo: (dia: Date) => void;
  agEditar?: Ag;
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
  const [clienteId, setClienteId] = useState(() => agEditar?.cliente?.id ?? '');
  const [profId,    setProfId]    = useState(() => agEditar?.profissional?.id ?? (podeOutras ? (profIdInicial ?? '') : meuUserId));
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
    return [{ uid: crypto.randomUUID(), servico_id: '', duracao: 60, valor: '' }];
  });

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
      setServicos(s.data ?? []);
      setPacotesCatalogo((pac.data ?? []).map((p: PacoteCatalogoOpt) => ({
        id: p.id, nome: p.nome, preco: p.preco, validade_dias: p.validade_dias,
        servicos: p.servicos ?? [],
      })));
    });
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
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <div>
            <h2 className="font-serif text-xl text-text">{agEditar ? 'Editar agendamento' : 'Novo agendamento'}</h2>
            <p className="text-text-3 text-xs mt-0.5 capitalize">
              {format(dataSel, "EEEE, dd 'de' MMMM", { locale: ptBR })}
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
              <AlertTriangle size={15} strokeWidth={2.5} style={{ color: 'var(--color-rose)' }}/>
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
              <AlertTriangle size={15} className="text-amber flex-shrink-0" strokeWidth={2.5}/>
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
                className="flex-1 h-9 rounded-xl text-white text-xs font-bold transition disabled:opacity-60"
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
              <AlertTriangle size={15} className="text-amber flex-shrink-0" strokeWidth={2.5}/>
              <p className="text-sm font-bold text-amber">{MSG_HORARIO_PASSADO}</p>
            </div>
            <div className="flex gap-2 px-4 pb-4">
              <button autoFocus type="button" onClick={voltarAoHorario}
                className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-text-2 hover:bg-bg transition bg-surface">
                Voltar
              </button>
              <button type="button" disabled={salvando}
                onClick={() => { const p = perguntaPassado; setPerguntaPassado(null); executarSalvar(p.inicio, p.fim); }}
                className="flex-1 h-9 rounded-xl text-white text-xs font-bold transition disabled:opacity-60"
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
          className="p-5 flex flex-col gap-4 min-w-0">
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
                  <UserPlus size={13} strokeWidth={2.5}/>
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
                    className="flex-1 h-8 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark transition disabled:opacity-50">
                    {salvandoCliente ? 'Cadastrando...' : 'Cadastrar e selecionar'}
                  </button>
                </div>
              </div>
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
                    <X size={13} strokeWidth={2.5}/>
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
                <X size={13} strokeWidth={2.5}/>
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
                        <X size={13} strokeWidth={2.5}/>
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
                <Plus size={12} strokeWidth={2.5}/> Adicionar serviço
              </button>
            </div>
            {linhas.filter(l => l.servico_id).length > 1 && (
              <p className="text-xs text-text-3 mt-1.5">
                Total: {totalDuracao} min · {fmtBRL(totalValor)}
              </p>
            )}
          </div>

          <div>
            <label className="block text-[13px] font-medium text-text-2 mb-1.5">Profissional</label>
            <SearchSelect aria-label="Profissional" options={profOpts} value={profId} onChange={setProfId} placeholder="Selecionar profissional..." required />
          </div>

          <div>
            <label htmlFor="data-agendamento" className="block text-[13px] font-medium text-text-2 mb-1.5">Data</label>
            <input id="data-agendamento" type="date" required defaultValue={format(dataSel, 'yyyy-MM-dd')}
              onChange={e => {
                if (!e.target.value) return;
                limparAvisoData();
                setDataSel(dataDoDia(e.target.value));
              }}
              className={inputClass} />
          </div>

          <div>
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
                                  ? 'bg-primary text-white border-primary'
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
            <label className="block text-[13px] font-medium text-text-2 mb-1.5">Observação <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
            <textarea aria-label="Observação" value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder="Notas sobre o atendimento..."
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none" />
          </div>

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
            <button type="submit" disabled={salvando || criandoCliente || (!!bloqueioConflitante && !idCriado) || edicaoTravada || !valoresOk || (pacoteFixoParcial && !idCriado)} className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-60">
              {salvando ? 'Salvando...' : idCriado ? 'Salvar serviços' : agEditar ? 'Salvar alterações' : 'Agendar'}
            </button>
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
  return a.data_hora_inicio < b.data_hora_fim && a.data_hora_fim > b.data_hora_inicio;
}

/**
 * Atribui lanes (faixas verticais internas) para agendamentos de uma coluna.
 * Ex: dois agendamentos simultâneos ficam em lane 0 e lane 1.
 */
function computeLanes(colAgs: Ag[]): Map<string, { lane: number; totalLanes: number }> {
  const sorted = [...colAgs].sort((a, b) =>
    a.data_hora_inicio.localeCompare(b.data_hora_inicio)
  );
  const result  = new Map<string, { lane: number; totalLanes: number }>();
  const laneEnd: string[] = []; // fim do último ag em cada lane

  for (const ag of sorted) {
    let lane = laneEnd.findIndex(end => end <= ag.data_hora_inicio);
    if (lane === -1) lane = laneEnd.length;
    laneEnd[lane] = ag.data_hora_fim;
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
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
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
                    className={`flex-1 h-10 text-sm font-semibold transition ${escopo === 'profissional' ? 'bg-primary text-white' : 'text-text-2 hover:bg-bg'}`}>
                    Um profissional
                  </button>
                  <button type="button" aria-pressed={escopo === 'geral'} onClick={() => setEscopo('geral')}
                    className={`flex-1 h-10 text-sm font-semibold transition ${escopo === 'geral' ? 'bg-primary text-white' : 'text-text-2 hover:bg-bg'}`}>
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
            <input type="date" aria-label={variosDias ? 'Primeiro dia' : 'Data do bloqueio'} value={dataBl} onChange={e => setDataBl(e.target.value)} className={inputCls}/>
          </div>
          {variosDias && (
            <div>
              <label className={labelCls}>Último dia</label>
              <input type="date" aria-label="Último dia" value={dataFimBl} onChange={e => setDataFimBl(e.target.value)} className={inputCls}/>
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
              className="flex-1 h-10 rounded-xl text-white text-sm font-bold transition disabled:opacity-60"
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
  if (pendentes.length === 0) return null;

  return (
    <>
      <button onClick={() => setAberto(true)}
        className="press flex items-center gap-2 px-3 h-10 rounded-2xl text-sm font-bold border transition"
        style={{ borderColor: 'var(--color-amber)', color: 'var(--color-amber)', background: 'var(--color-amber-soft)' }}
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
                        className="flex-1 h-8 rounded-lg text-white text-xs font-bold" style={{ background: 'var(--color-rose)' }}>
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
                        className="flex-1 h-8 rounded-lg text-white text-xs font-bold" style={{ background: 'var(--color-green)' }}>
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

/**
 * Modal "Detalhes" do atendimento. `apenasMobile`: só aparece abaixo de `lg` (no desktop a Timeline
 * usa o painel lateral) e por isso usa `.bm-modal-mobile`, que não trava a rolagem no desktop.
 * Quem usa `apenasMobile` trava a rolagem por conta própria (hook de trava com `apenasMobile`).
 */
function ModalDetalhe({ apenasMobile = false, onClose, children }: {
  apenasMobile?: boolean; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <ModalTeclado aria-label="Detalhes do atendimento" aoFechar={onClose} className={`${apenasMobile ? 'lg:hidden bm-modal-mobile' : 'bm-modal'} fixed inset-0 z-50 flex items-center justify-center p-4`}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-xl shadow-xl w-full max-w-sm max-h-[88dvh] flex flex-col">
        <div className="flex items-center justify-between px-4 h-12 border-b border-border flex-shrink-0">
          <p className="text-[14.5px] font-semibold text-text">Detalhes do atendimento</p>
          <button type="button" aria-label="Fechar detalhes" onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-bg flex items-center justify-center text-text-4 transition">
            <X size={14} />
          </button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          {children}
        </div>
      </div>
    </ModalTeclado>
  );
}

/**
 * TimelineView — Visão por hora dos agendamentos do dia.
 *
 * Uma coluna por profissional (`colunasDaTimeline`): só a escolhida, ou todas em
 * "Todas as profissionais", com o nome no topo e rolagem horizontal. Agendamentos são
 * blocos posicionados pelo horário e duração (Brasília) dentro da janela do dia.
 * Sobreposições são detectadas e exibidas lado a lado.
 * Clicar num bloco abre o AgCard no painel lateral.
 */
function TimelineView({
  ags, vespera = [], bloqueios, profissionaisEmpresa, filtro, loading, empresaId, categoriasCustom, onStatus, dataSel, onEditar, onNovo, onEditarBloqueio, onPedirRemoverBloqueio, onAvisoBloqueio, meuUserId, podeAlterar,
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
  onNovo: (params: { hora: string; profId: string }) => void;
  onEditarBloqueio: (b: Bloqueio) => void;
  onPedirRemoverBloqueio: (b: Bloqueio) => void;
  onAvisoBloqueio: (msg: string) => void;
  meuUserId: string;
  /** Falso = atendimento de outra profissional sem `agenda.gerenciar_outras` (só leitura). */
  podeAlterar: (ag: Ag) => boolean;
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
  const [hoverInfo, setHoverInfo] = useState<{ profId: string; y: number; horaStr: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chaveDia = chaveDiaExibido(dataSel);

  // Janela do dia: 7h–21h esticada para caber todo atendimento e bloqueio visível.
  const janela = useMemo(() => janelaDoDia(itensDaJanela(chaveDia, ags.map(a => ({ data_hora_inicio: a.data_hora_inicio, data_hora_fim: a.data_hora_fim })), [...bloqueios, ...intervalosDaVespera(vespera)])), [ags, vespera, bloqueios, chaveDia]);
  const alturaTotal = alturaDaJanela(janela);
  const horas = horasDaJanela(janela);

  // Rola até o horário atual (ou o começo da janela) quando a grade aparece — ao montar ela
  // ainda é o esqueleto de carregamento, por isso depende de `loading`.
  const posicionarGrade = useEffectEvent(() => {
    if (!scrollRef.current) return;
    const top = topoAgora(new Date().toISOString(), chaveDia, janela) ?? 0;
    scrollRef.current.scrollTop = Math.max(0, top - 143);
  });
  useEffect(() => {
    if (!loading) posicionarGrade();
  }, [loading, chaveDia]);

  // Colunas da timeline: a profissional escolhida, ou todas em "Todas" (sempre, mesmo sem
  // agendamento) + qualquer profissional que apareça só nos agendamentos do dia
  // e não esteja na lista (defensivo — ex.: profissional desativado depois).
  const colunas = useMemo(
    () => colunasComExtras(ags, profissionaisEmpresa, filtro, a => a.profissional),
    [ags, profissionaisEmpresa, filtro],
  );
  const profissionais = colunas.map(c => c.profissional);

  // Categorias de serviço presentes no dia (legenda de cores)
  const categoriasPresentes = useMemo(() => {
    const set = new Set<string>();
    for (const ag of ags) categoriasDoAg(ag, categoriasCustom).forEach(c => set.add(c));
    return Array.from(set);
  }, [ags, categoriasCustom]);

  // Atualiza linha e atalho sem refazer a consulta nem mover a grade durante a leitura.
  const [agora, setAgora] = useState(() => new Date().toISOString());
  useEffect(() => {
    const atualizar = () => { if (!document.hidden) setAgora(new Date().toISOString()); };
    const timer = window.setInterval(atualizar, 30_000);
    document.addEventListener('visibilitychange', atualizar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', atualizar);
    };
  }, []);
  const agoraTop = topoAgora(agora, chaveDia, janela);
  const cursor = useHorariosAgenda(chaveDia, janela, colunas.length, agoraTop);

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

  return (
    <div className="flex flex-col gap-2 min-w-0">
      {/* Legenda: cor de cada categoria de serviço presente no dia */}
      {(categoriasPresentes.length > 0 || agoraTop !== null) && (
        <div className="legenda-dia flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
          {agoraTop !== null && (
            <button type="button" className="ir-agora" title="Voltar ao horário atual"
              onClick={() => scrollRef.current?.scrollTo({
                top: Math.max(0, agoraTop - 143),
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              })}>
              Agora · {horaBRT(agora)}
            </button>
          )}
          {categoriasPresentes.map(c => {
            const info = infoCategoria(c, categoriasCustom);
            return (
              <span key={c} className="inline-flex items-center gap-1.5 text-[12px] text-text-3">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: info.cor }}/>{info.label}
              </span>
            );
          })}
        </div>
      )}
      <div className="flex gap-4 items-start min-w-0">

      {/* ── Grid de timeline ── */}
      <div className="flex-1 border border-border rounded-[10px] overflow-hidden bg-surface min-w-0 w-full">

        {/* Área scrollável (nos dois sentidos). Cabeçalho e colunas ficam no mesmo container: em
            "Todas", a rolagem horizontal move os nomes junto com as colunas. */}
        <p id="agenda-atalhos-grade" className="sr-only">
          Setas para cima e para baixo mudam 15 minutos. Esquerda e direita trocam profissional.
          Page Up e Page Down mudam uma hora. Enter abre o formulário sem confirmar.
        </p>
        <div ref={scrollRef} role="group" aria-label="Horários do dia" className="overflow-auto" style={{ maxHeight: '62dvh' }}>
          <div style={{ minWidth: 'max-content' }}>

        {/* Cabeçalho com nomes dos profissionais — sticky top-0 na rolagem vertical */}
        <div className="sticky top-0 z-40 flex border-b border-border bg-surface">
          <div className="w-10 md:w-12 flex-shrink-0 border-r border-border-soft" />
          {colunas.map(({ profissional: prof, itens }) => {
            const qtd = itens.filter(a => a.status !== 'cancelado').length;
            return (
              <div key={prof.id}
                className="bm-cabecalho-prof flex-1 min-w-[150px] border-r border-border-soft last:border-r-0 px-3 h-11 flex items-center gap-2"
                title={prof.nome}>
                <Retrato nome={prof.nome} src={fotos.get(prof.id)} tam={26} equipe />
                <p className="text-[13.5px] font-semibold text-text whitespace-nowrap leading-none truncate">{prof.nome}</p>
                <span className="ml-auto text-[12px] text-text-3 whitespace-nowrap tabular-nums">{qtd} atend.</span>
              </div>
            );
          })}
        </div>

          <div className="flex">

            {/* Coluna de horas */}
            <div
              className="w-10 md:w-12 flex-shrink-0 border-r border-border-soft relative"
              style={{ height: alturaTotal }}>
              {horas.map(h => (
                <div key={h}
                  style={{ top: (h - janela.ini) * TL_HOUR_H }}
                  className="absolute inset-x-0 flex justify-center">
                  <span className="text-[11.5px] text-text-3 mt-1 tabular-nums">
                    {String(h).padStart(2, '0')}:00
                  </span>
                </div>
              ))}
            </div>

            {/* Colunas por profissional */}
            {colunas.map(({ profissional: prof, itens: colAgs }, coluna) => {
              // Continuações da véspera entram nas faixas: um atendimento que começa logo depois da
              // meia-noite divide a coluna com elas em vez de ficar por cima.
              const vesperaCol = vespera.filter(v => v.status !== 'faltou' && v.status !== 'cancelado' && (v.profissional?.id ?? v.profissional_id) === prof.id);
              const laneMap = computeLanes([...vesperaCol, ...colAgs]);

              return (
                <div key={prof.id}
                  className="bm-coluna-prof flex-1 min-w-[150px] border-r border-border-soft last:border-r-0 relative cursor-cell"
                  style={{ height: alturaTotal }}
                  onClick={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const horaStr = horaDoClique(e.clientY - rect.top, janela);
                    abrirHorario(horaStr, prof.id);
                  }}
                  onMouseMove={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const y = e.clientY - rect.top;
                    setHoverInfo({ profId: prof.id, y, horaStr: horaDoClique(y, janela) });
                  }}
                  onMouseLeave={() => setHoverInfo(null)}>

                  <button type="button" {...cursor.botao(coluna)}
                    aria-label={`Agendar às ${cursor.hora} com ${prof.nome}`} aria-describedby="agenda-atalhos-grade"
                    onClick={e => { e.stopPropagation(); abrirHorario(cursor.hora, prof.id); }}
                    className="pointer-events-none absolute inset-x-1 z-30 flex items-center justify-center gap-2 rounded bg-primary text-white text-[12px] font-semibold tabular-nums opacity-0 focus:opacity-100">
                    <span>{cursor.hora}</span>
                    <span aria-hidden>↕ 15 min · Enter</span>
                  </button>

                  {/* Linhas de hora */}
                  {horas.map(h => (
                    <div key={h}
                      style={{ top: (h - janela.ini) * TL_HOUR_H }}
                      className="absolute inset-x-0 border-t border-border-soft" />
                  ))}

                  {/* Linhas de meia hora */}
                  {horas.slice(0, -1).map(h => (
                    <div key={`${h}h30`}
                      style={{ top: (h - janela.ini) * TL_HOUR_H + TL_HOUR_H / 2 }}
                      className="absolute inset-x-0 border-t border-border-soft/50" />
                  ))}

                  {/* Linha de agora */}
                  {agoraTop !== null && (
                    <div style={{ top: agoraTop }}
                      className="absolute inset-x-0 z-20 pointer-events-none">
                      <div className="border-t-2" style={{ borderColor: 'var(--color-rose)' }}>
                        <div className="w-2.5 h-2.5 rounded-full absolute -left-1.5 -top-[5px]" style={{ background: 'var(--color-rose)' }} />
                      </div>
                    </div>
                  )}

                  {/* Hover guide */}
                  {hoverInfo?.profId === prof.id && (
                    <div className="absolute inset-x-0 pointer-events-none z-30" style={{ top: hoverInfo.y }}>
                      <div className="absolute inset-x-0 border-t" style={{ borderColor: 'var(--color-ink4)' }} />
                      <span className="absolute right-1.5 -top-4 text-[10.5px] font-semibold text-text-2 bg-surface px-1.5 py-0.5 rounded border border-border whitespace-nowrap tabular-nums">
                        {hoverInfo.horaStr}
                      </span>
                    </div>
                  )}

                  {/* Bloqueios de horário */}
                  {/* Quem chama já passa só os visíveis do dia (`bloqueiosVisiveis` + `bloqueiosDoDia`); aqui só os da coluna. */}
                  {bloqueiosDaProfissional(bloqueios, prof.id)
                    .map(bl => {
                      const { top: topBl, height: hBl } = posicaoNaTimeline(bl.data_inicio, bl.data_fim, chaveDia, janela, 20);
                      const pendente    = bl.situacao === 'pendente';
                      const podeRemover = podeAprovarBloqueios
                        || (pendente && bl.criado_por === meuUserId);
                      return (
                        <div key={bl.id}
                          onClick={e => e.stopPropagation()}
                          className="absolute overflow-hidden z-5 flex flex-col"
                          style={{
                            top: topBl, height: hBl, left: 4, right: 4,
                            borderRadius: 6,
                            background: 'repeating-linear-gradient(135deg, var(--color-surface2) 0 6px, var(--color-bg2) 6px 12px)',
                            border: pendente ? '1px solid var(--color-amber)' : '1px solid var(--color-border)',
                          }}>
                          <div className="flex items-center justify-between px-2 py-1 gap-1">
                            {podeEditarBloqueio(bl, podeAprovarBloqueios, meuUserId) ? (
                              <button type="button" onClick={() => onEditarBloqueio(bl)} title="Editar bloqueio"
                                aria-label={`Editar bloqueio de ${prof.nome} às ${horaBRT(bl.data_inicio)}`}
                                className="flex-1 min-w-0 flex items-center gap-1 text-left text-[11.5px] font-semibold text-text-2 hover:underline before:absolute before:inset-0">
                                <span className="truncate">{bl.titulo || 'Bloqueio'}</span>
                                <Pencil size={10} strokeWidth={2.25} className="flex-shrink-0" aria-hidden/>
                              </button>
                            ) : (
                              <span className="text-[11.5px] font-semibold truncate text-text-2">
                                {bl.titulo || 'Bloqueio'}
                              </span>
                            )}
                            {podeRemover && (
                              <button
                                onClick={e => { e.stopPropagation(); onPedirRemoverBloqueio(bl); }}
                                className="relative flex-shrink-0 w-5 h-5 flex items-center justify-center rounded hover:bg-surface transition"
                                title="Remover bloqueio" aria-label={`Remover bloqueio de ${prof.nome} às ${horaBRT(bl.data_inicio)}`}>
                                <X size={11} strokeWidth={2.5} style={{ color: 'var(--color-ink3)' }}/>
                              </button>
                            )}
                          </div>
                          {pendente && (
                            <span className="px-2 text-[11px] font-semibold leading-none truncate" style={{ color: 'var(--color-amber)' }}>
                              aguardando aprovação
                            </span>
                          )}
                        </div>
                      );
                    })}

                  {/* Continuação da véspera (começou ontem e passa da meia-noite): recortada a partir de 00:00 */}
                  {vesperaCol
                    .map(v => {
                      const { lane: laneV, totalLanes: totalV } = laneMap.get(v.id) ?? { lane: 0, totalLanes: 1 };
                                      const { top: topV, height: hV } = posicaoNaTimeline(v.data_hora_inicio, v.data_hora_fim, chaveDia, janela, 26);
                      const corV = corDoAg(v, categoriasCustom);
                      const selV = agSel?.id === v.id;
                      return (
                        <button
                          key={`vespera-${v.id}`}
                          type="button" aria-expanded={selV}
                          onClick={e => verCartao(e, selV ? null : v)}
                          style={{
                            top: topV + 2, height: hV - 4,
                            ['--lane' as string]: laneV, ['--lanes' as string]: totalV, zIndex: selV ? 15 : laneV + 1,
                            borderRadius: 7,
                            border: `1px solid ${suave(corV, 35)}`,
                            borderLeft: `3px solid ${corV}`,
                            background: `linear-gradient(${suave(corV, 12)}, ${suave(corV, 12)}), var(--color-surface)`,
                            outline: selV ? `2px solid ${corV}` : undefined, outlineOffset: 1,
                          }}
                          className={`bm-ag-bloco absolute overflow-hidden text-left transition-colors ${selV ? '' : 'hover:brightness-[0.97]'}`}
                        >
                          <div className="px-2 py-1 h-full flex flex-col justify-start gap-0.5 min-w-0">
                            <p className="text-[12.5px] font-semibold leading-tight truncate text-text">
                              {v.cliente?.nome ?? '—'}
                            </p>
                            <span className="text-[11.5px] leading-tight whitespace-nowrap tabular-nums text-text-3 truncate">
                              desde ontem {horaBRT(v.data_hora_inicio)}
                            </span>
                            {hV >= 44 && (
                              <p className="text-[11.5px] text-text-3 leading-tight truncate">
                                até {horaBRT(v.data_hora_fim)} · {nomesServicosDoAg(v)}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}

                  {/* Blocos de agendamento — cor por tipo de serviço, status via borda/ícone */}
                  {colAgs.map(ag => {
                    const { lane, totalLanes } = laneMap.get(ag.id) ?? { lane: 0, totalLanes: 1 };
                    const { top, height: h } = posicaoNaTimeline(ag.data_hora_inicio, ag.data_hora_fim, chaveDia, janela, 26);
                    const cats     = categoriasDoAg(ag, categoriasCustom);
                    const corCat   = infoCategoria(cats[0] ?? 'outros', categoriasCustom).cor;
                    const inativo  = ag.status === 'faltou' || ag.status === 'cancelado';
                    // Pedido do dono (2026-12): em aberto, o cartão todo pintado na cor da categoria;
                    // concluído com a comanda fechada, a mesma cor um pouco acinzentada e mais clara.
                    const fechado  = ag.status === 'concluido' && !!ag.comanda_id;
                    const cor      = fechado ? `color-mix(in srgb, ${corCat} 65%, #9A96A3)` : corCat;
                    const fundo    = fechado ? 16 : 30;
                    const selecionado = agSel?.id === ag.id;

                    return (
                      <button
                        key={ag.id}
                        type="button" aria-expanded={selecionado}
                        onClick={e => verCartao(e, selecionado ? null : ag)}
                        onDoubleClick={e => { e.stopPropagation(); if (podeAlterar(ag)) onEditar?.(ag); }}
                        style={{
                          top:         top + 2,
                          height:      h - 4,
                          // Lado a lado no computador; em cascata no celular (ver .bm-ag-bloco em globals.css).
                          ['--lane' as string]: lane, ['--lanes' as string]: totalLanes,
                          zIndex: selecionado ? 15 : lane + 1,
                          borderRadius: 7,
                          border: inativo
                            ? '1px solid var(--color-border)'
                            : `1px solid ${suave(cor, fechado ? 30 : 45)}`,
                          borderLeft: inativo ? undefined : `3px solid ${cor}`,
                          background: inativo
                            ? 'repeating-linear-gradient(135deg, var(--color-surface2) 0 5px, var(--color-bg2) 5px 10px)'
                            : `linear-gradient(${suave(cor, fundo)}, ${suave(cor, fundo)}), var(--color-surface)`,
                          outline: selecionado ? `2px solid ${cor}` : undefined,
                          outlineOffset: 1,
                        }}
                        className={`bm-ag-bloco absolute overflow-hidden text-left transition-colors
                          ${selecionado ? '' : 'hover:brightness-[0.97]'}`}
                      >
                        <div className={`px-2 h-full flex min-w-0 ${h < 40 ? 'flex-row items-center gap-1.5' : 'flex-col justify-start gap-0.5 py-1'}`}>
                          <div className={`flex items-center gap-1 min-w-0 ${h < 40 ? 'flex-shrink' : ''}`}>
                            <p className={`text-[12.5px] font-semibold leading-tight truncate flex-1 ${inativo ? 'text-text-3 line-through' : fechado ? 'text-text-2' : 'text-text'}`}>
                              {ag.cliente?.nome ?? '—'}
                            </p>
                            {ag.status === 'concluido' && (
                              <Check size={12} strokeWidth={3} className="flex-shrink-0" style={{ color: 'var(--color-green)' }}/>
                            )}
                            {cats.length > 1 && (
                              <span className="flex gap-0.5 flex-shrink-0" aria-hidden>
                                {cats.slice(1, 4).map(c => (
                                  <span key={c} className="w-1.5 h-1.5 rounded-full" style={{ background: infoCategoria(c, categoriasCustom).cor }}/>
                                ))}
                              </span>
                            )}
                          </div>
                          <p className={`text-[11.5px] leading-tight truncate tabular-nums ${inativo ? 'text-text-4' : 'text-text-3'} ${h < 40 ? 'flex-shrink-0' : ''}`}>
                            <span className="whitespace-nowrap">{horaBRT(ag.data_hora_inicio)}–{horaBRT(ag.data_hora_fim)}</span>
                            {h >= 40 && <> · {nomesServicosDoAg(ag)}</>}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}

          </div>
          </div>
        </div>
      </div>

      {/* ── Painel lateral — detalhes do agendamento ── */}
      {agSel && (
        <>
          {/* Mobile: modal centralizado — mesmo padrão dos modais de despesa */}
          <ModalDetalhe apenasMobile onClose={() => setAgSel(null)}>
            <AgCard ag={agSel} statusInline cor={corDoAg(agSel, categoriasCustom)} somenteLeitura={!podeAlterar(agSel)}
              onStatus={(id, s) => { setAgSel(null); onStatus(id, s); }}
              onEditar={onEditar ? ag => { setAgSel(null); onEditar(ag); } : undefined}/>
            <DetalheAtendimento ag={agSel} comanda={comandaSel} empresaId={empresaId} podeAlterar={podeAlterar(agSel)}/>
          </ModalDetalhe>

          {/* Desktop: painel lateral */}
          <div className="hidden lg:block w-80 flex-shrink-0" role="region" aria-label="Detalhes do atendimento"
            onKeyDown={e => {
              if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
                e.preventDefault();
                fecharDetalhes();
              }
            }}>
            <div className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[10px] border border-border bg-surface">
              <div className="flex items-center justify-between px-4 h-12 border-b border-border-soft">
                <p className="text-[14.5px] font-semibold text-text">Detalhes do atendimento</p>
                <button ref={fecharPainel} type="button" onClick={fecharDetalhes} aria-label="Fechar detalhes"
                  className="w-7 h-7 rounded-md hover:bg-bg flex items-center justify-center text-text-3 transition">
                  <X size={14} />
                </button>
              </div>
              <div className="p-3">
              <AgCard ag={agSel} cor={corDoAg(agSel, categoriasCustom)} somenteLeitura={!podeAlterar(agSel)}
                onStatus={(id, s) => { setAgSel(null); onStatus(id, s); }}
                onEditar={onEditar ? ag => { setAgSel(null); onEditar(ag); } : undefined}/>
              <DetalheAtendimento ag={agSel} comanda={comandaSel} empresaId={empresaId} podeAlterar={podeAlterar(agSel)}/>
              </div>
            </div>
          </div>
        </>
      )}

      </div>
    </div>
  );
}

// ── Lista do dia ─────────────────────────────────────────────

function ListaDia({ ags, bloqueios, loading, dataSel, empresaId, onNovo, onStatus, onEditar, podeAlterar, nomeProfissional, meuUserId, podeAprovar, onEditarBloqueio, onPedirRemoverBloqueio, categoriasCustom }: {
  ags: Ag[];
  /** Categorias personalizadas: a barra de cada cartão tem a cor da categoria do serviço. */
  categoriasCustom: CategoriaCustom[];
  /** Bloqueios visíveis do dia (mesmo filtro por profissional da Timeline). */
  bloqueios: Bloqueio[];
  loading: boolean; dataSel: Date; empresaId: string;
  onNovo: () => void; onStatus: (id: string, s: string) => void;
  onEditar?: (ag: Ag) => void;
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
  const comandaDet = useDetalheComanda(agDet);
  useScrollLock(!!agDet);
  return (
    <div>
      {agDet && (
        <ModalDetalhe onClose={() => setAgDetId(null)}>
          <AgCard ag={agDet} statusInline cor={corDoAg(agDet, categoriasCustom)} somenteLeitura={!podeAlterar(agDet)}
            onStatus={(id, st) => { setAgDetId(null); onStatus(id, st); }}
            onEditar={onEditar ? ag => { setAgDetId(null); onEditar(ag); } : undefined}/>
          <DetalheAtendimento ag={agDet} comanda={comandaDet} empresaId={empresaId} podeAlterar={podeAlterar(agDet)}/>
        </ModalDetalhe>
      )}
      <p className="text-[14.5px] font-semibold text-text mb-3 first-letter:uppercase">
        {chaveDiaExibido(dataSel) === hojeBRT() ? 'Hoje' : format(dataSel, "EEEE, dd 'de' MMMM", { locale: ptBR })}
        {!loading && (
          <span className="ml-2 text-text-3 font-normal text-[13px]">
            {ags.length} {ags.length === 1 ? 'agendamento' : 'agendamentos'}
          </span>
        )}
      </p>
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
          <button onClick={onNovo}
            className="press flex items-center justify-center gap-2 w-full h-12 rounded-[10px] border border-dashed border-border hover:bg-surface transition-colors">
            <CalendarPlus size={16} style={{ color: 'var(--color-primary)' }} strokeWidth={2}/>
            <span className="text-[13.5px] font-semibold" style={{ color: 'var(--color-primary)' }}>
              Agendar outro horário
            </span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 py-4 px-1 text-text-3 text-sm">
          <span>Nenhum agendamento para este dia.</span>
          <button onClick={onNovo} className="text-primary font-semibold hover:underline self-start whitespace-nowrap">Agendar um horário</button>
        </div>
        )}
        </>
      )}
    </div>
  );
}

/** Detalhes do atendimento aberto na Semana (mesmo conteúdo do detalhe da lista e da Timeline). */
function DetalheDaSemana({ ag, empresaId, cor, podeAlterar, onStatus, onEditar, onClose }: {
  ag: Ag; empresaId: string; cor: string; podeAlterar: boolean;
  onStatus: (id: string, s: string) => void; onEditar: (ag: Ag) => void; onClose: () => void;
}) {
  const comanda = useDetalheComanda(ag);
  useScrollLock();
  return (
    <ModalDetalhe onClose={onClose}>
      <AgCard ag={ag} statusInline cor={cor} somenteLeitura={!podeAlterar}
        onStatus={(id, st) => { onClose(); onStatus(id, st); }}
        onEditar={a => { onClose(); onEditar(a); }}/>
      <DetalheAtendimento ag={ag} comanda={comanda} empresaId={empresaId} podeAlterar={podeAlterar}/>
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
  const [agsMes,     setAgsMes]    = useState<Map<string, number>>(new Map());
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

  // Busca na lista do dia/mês: cliente, serviço ou profissional (ignora acentos e maiúsculas).
  const [busca, setBusca] = useState('');
  const agsDaLista = useMemo(
    () => filtrarPorBusca(agsDaTela, busca, a => [a.cliente?.nome, a.servico?.nome, a.profissional?.nome]),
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
  const loading = diaCarregado !== consultaDia;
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
          // `*` traz comanda_id, pacote_cliente_id e desconto_rateado (este só com a 090, sem quebrar antes
          // dela) — o resumo do dia usa o valor cobrado, igual ao app.
          .select(`*,
            cliente:clientes!agendamentos_cliente_id_fkey(id,nome,telefone),
            profissional:users!agendamentos_profissional_id_fkey(id,nome),
            servico:servicos(id,nome,duracao_minutos,categoria,categoria_id),
            agendamento_servicos(servico_id,valor,duracao_minutos,ordem,servico:servicos(id,nome,categoria,categoria_id))`)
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
        select: `*,
          cliente:clientes!agendamentos_cliente_id_fkey(id,nome,telefone),
          profissional:users!agendamentos_profissional_id_fkey(id,nome),
          servico:servicos(id,nome,duracao_minutos,categoria,categoria_id),
          agendamento_servicos(servico_id,valor,duracao_minutos,ordem,servico:servicos(id,nome,categoria,categoria_id))`,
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
      } catch (e) {
        if (!ativo) return;
        // Mantém a lista anterior: uma falha não pode se passar por um dia vazio.
        setErroDia(mensagemErroBanco(e as { message?: string; code?: string }, consultaDia.porSemana ? 'carregar a agenda da semana' : 'carregar a agenda do dia'));
      }
      setDiaCarregado(consultaDia);
    })();
    return () => { ativo = false; };
  }, [consultaDia, fetchDia]);

  // Contagem por dia e bloqueios da grade da visão Mês (42 dias, domingo primeiro).
  const fetchMes = useCallback((mes: Date, empId: string) => {
    const grade = gradeDoMes(mes);
    const { startIso, endIso } = limitesDias(chaveDiaExibido(grade[0]), chaveDiaExibido(grade[grade.length - 1]));
    return Promise.all([
      buscarPaginas((de, ate): Pagina<Pick<Ag, 'id' | 'data_hora_inicio'>> => {
        let q = supabase
          .from('agendamentos')
          .select('id, data_hora_inicio')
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
      const map = new Map<string, number>();
      for (const row of rows) {
        const dia = chaveDiaBRT(row.data_hora_inicio);
        map.set(dia, (map.get(dia) ?? 0) + 1);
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

  /** Move a seleção um dia por vez; realoca a faixa da semana quando o dia sai da semana visível */
  function navDia(dir: number) {
    const novaData = addDays(dataSel, dir);
    setDataSel(novaData);
    if (!semana.some(s => isSameDay(s, novaData)))
      setSemana(semanaDoDia(novaData));
  }

  /** Semana inteira para trás ou para a frente, mantendo o dia da semana. */
  function navSemana(dir: number) { selecionarDia(addDays(dataSel, 7 * dir)); }

  function navMes(dir: number) {
    selecionarDia(dir > 0 ? addMonths(dataSel, 1) : subMonths(dataSel, 1));
  }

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
    if (status === 'concluido' && ag?.cliente) {
      setAvaliacaoAg({
        agId: id,
        clienteNome: ag.cliente.nome,
        clienteId: ag.cliente.id,
      });
    }
  }

  /** Recarrega as marcas de bloqueio do calendário (só na visão Mês) depois de mexer num bloqueio. */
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

  return (
    <div className="bm-page">
      <Suspense fallback={null}>
        <ParametroDeEntrada parametro="novo" pronto={!!empresaId && !!meuUserId && !!filtroProfissional}
          abrir={valor => {
            if (valor !== '1' || modal || agEditar) return;
            setModalParams({});
            setModal(true);
          }} />
      </Suspense>
      {/* Toast de erro */}
      {toastErro && (
        <div role="alert" className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-red text-white px-5 py-3 rounded-2xl shadow-lg font-semibold text-sm pointer-events-none">
          {toastErro}
        </div>
      )}

      {erroDia && (
        <div role="alert" className="mb-4 rounded-xl bg-red-soft text-red text-sm font-semibold px-4 py-3">
          {erroDia} Os dados abaixo podem estar desatualizados.
        </div>
      )}

      {/* Header (padrão do dono, 2026-12): título; Exportar e olho no canto; ações embaixo, "Novo" por último. */}
      <CabecalhoTela
        rotulo={format(dataSel, 'MMMM yyyy', { locale: ptBR })}
        titulo="Agenda"
        acoesTopo={
          <ExportButton
            disabled={loading || !!erroDia}
            variant="icone"
            definicao={porSemana ? definicaoAgenda(semanaAgendadas.startDate, semanaAgendadas.endDate) : definicaoAgenda(format(dataSel, 'yyyy-MM-dd'))}
            getLinhas={() => agsDaTela.map(a => ({ inicio: a.data_hora_inicio, cliente: a.cliente?.nome ?? null, servico: a.servico?.nome ?? null, profissional: a.profissional?.nome ?? null, valor: a.valor, status: STATUS[a.status]?.label ?? a.status }))}
          />
        }
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full">
          {/* Toggle view */}
          {/* Dia = grade com uma coluna por profissional; Semana = um dia por coluna, uma faixa por profissional; Mês = calendário. */}
          <div className="w-full sm:w-auto flex p-[3px] rounded-lg" style={{ background: 'var(--color-bg2)' }} role="group" aria-label="Visão da agenda">
            {([
              { key: 'timeline', label: 'Dia'    },
              { key: 'semana',   label: 'Semana' },
              { key: 'mes',      label: 'Mês'    },
            ] as const).map(({ key, label }) => (
              <button key={key} type="button" onClick={() => setView(key)} aria-pressed={view === key}
                className="flex-1 h-[34px] px-4 rounded-md text-[13px] transition-colors"
                style={view === key
                  ? { background: 'var(--color-surface)', color: 'var(--color-ink)', fontWeight: 650, boxShadow: '0 1px 2px rgba(31,24,48,0.08)' }
                  : { color: 'var(--color-ink3)', fontWeight: 500 }}>{label}</button>
            ))}
          </div>
          {ehGestao && profissionaisEmpresa.length > 1 && (
            <div className="w-full sm:w-60">
              <SeletorProfissionais profissionais={profissionaisEmpresa} selecao={selecao} padraoId={meuUserId} onMudar={mudarSelecao}/>
            </div>
          )}
          <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
            <button type="button" onClick={() => setModalBloq(true)}
              className="press flex items-center gap-1.5 px-3 h-10 rounded-lg text-sm font-semibold border transition hover:brightness-[0.97]"
              // Levemente vermelho (pedido do dono, 2026-12): fundo rosado e texto rosa.
              style={{ color: 'var(--color-rose)', background: 'var(--color-rose-soft)', borderColor: 'color-mix(in srgb, var(--color-rose) 30%, transparent)' }}
              title="Bloquear horário">
              <Ban size={15} strokeWidth={2}/><span>Bloquear</span>
            </button>
            {podeAprovarBloqueios && (
              <PendentesBloqueioBtn
                pendentes={bloqueiosPendentes}
                onAprovar={aprovarBloqueio}
                onRecusar={recusarBloqueio}
              />
            )}
            <span className="flex-1 sm:hidden"/>
            <BotaoCriar rotulo="Agendar" onClick={() => { setModalParams({}); setModal(true); }}/>
          </div>
        </div>
      </CabecalhoTela>

      {/* Semana no computador: anda de 7 em 7 dias (os dias são o cabeçalho da grade) */}
      {porSemana && (
        <div className="hidden md:flex items-center gap-2 mb-4">
          <button type="button" onClick={() => navSemana(-1)} aria-label="Semana anterior"
            className="w-10 h-10 rounded-lg border border-border bg-surface flex items-center justify-center text-text-3 hover:bg-bg transition">
            <ChevronLeft size={17}/>
          </button>
          <button type="button" onClick={() => navSemana(1)} aria-label="Próxima semana"
            className="w-10 h-10 rounded-lg border border-border bg-surface flex items-center justify-center text-text-3 hover:bg-bg transition">
            <ChevronRight size={17}/>
          </button>
          <p className="ml-1 text-[16px] font-semibold text-text">
            {format(semana[0], semana[0].getMonth() === semana[6].getMonth() ? 'd' : "d 'de' MMMM", { locale: ptBR })} a {format(semana[6], "d 'de' MMMM", { locale: ptBR })}
          </p>
          {!semana.some(d => chaveDiaExibido(d) === hojeBRT()) && (
            <button type="button" onClick={() => selecionarDia(dataDoDia(hojeBRT()))}
              className="h-10 px-3 rounded-lg border border-border bg-surface text-[13px] font-semibold text-primary hover:bg-bg transition">
              Voltar para hoje
            </button>
          )}
        </div>
      )}

      {/* Navegador de dias — Timeline sempre; na Semana só no celular, que mostra um dia por vez */}
      {(view === 'semana' || view === 'timeline') && (
        <div className={`mb-4 flex items-center gap-0.5 sm:gap-1 rounded-[10px] border border-border bg-surface p-1 sm:p-1.5 max-w-full ${porSemana ? 'md:hidden' : ''}`}>
          <button onClick={() => navDia(-1)} aria-label="Dia anterior"
            className="w-7 sm:w-9 h-14 rounded-md flex items-center justify-center text-text-3 hover:bg-bg transition flex-shrink-0">
            <ChevronLeft size={17}/>
          </button>
          <div role="group" aria-label="Dias da semana. Use as setas para mudar de data." className="flex flex-1 gap-0.5 sm:gap-1 min-w-0">
            {semana.map(d => {
              const sel = isSameDay(d, dataSel);
              const hj  = chaveDiaExibido(d) === hojeBRT();
              return (
                <button type="button" key={d.toISOString()} {...botaoData(d)} onClick={() => selecionarDia(d)} aria-pressed={sel} aria-current={hj ? 'date' : undefined}
                  aria-label={format(d, "EEEE, d 'de' MMMM", { locale: ptBR })}
                  className="press flex-1 min-w-0 h-14 rounded-md flex flex-col items-center justify-center transition-colors"
                  style={{ background: sel ? 'var(--color-primary)' : undefined }}>
                  <span className="text-[11px] leading-none mb-1" style={{ color: sel ? 'rgba(255,255,255,0.75)' : 'var(--color-ink3)' }}>{DIAS[d.getDay()]}</span>
                  <span className="text-[15px] font-semibold leading-none tabular-nums" style={{ color: sel ? '#fff' : 'var(--color-ink)' }}>{format(d, 'd')}</span>
                  <span className="w-1 h-1 rounded-full mt-1" style={{ background: hj ? (sel ? '#fff' : 'var(--color-rose)') : 'transparent' }} />
                </button>
              );
            })}
          </div>
          <button onClick={() => navDia(1)} aria-label="Próximo dia"
            className="w-7 sm:w-9 h-14 rounded-md flex items-center justify-center text-text-3 hover:bg-bg transition flex-shrink-0">
            <ChevronRight size={17}/>
          </button>
        </div>
      )}

      <ClientesAgendadasFaixa
        resumo={agendadas.resumo} carregando={agendadas.carregando} erro={agendadas.erro}
        rotuloSemana={`${format(dataDoDia(semanaAgendadas.startDate), 'dd/MM')}–${format(dataDoDia(semanaAgendadas.endDate), 'dd/MM')}`}
        rotuloMes={format(dataSel, 'MMMM', { locale: ptBR })}
      />

      {view !== 'timeline' && (
        <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar cliente, serviço ou profissional"
          ariaLabel="Buscar na agenda" className="mb-4"/>
      )}

      {view === 'semana' ? (
        <SemanaView
          ags={agsDaLista}
          bloqueios={bloqueiosDaTela}
          dias={semana}
          diaSel={chaveDiaSel}
          profissionais={profissionaisNaTela}
          filtro={filtro}
          loading={loading}
          buscando={busca.trim() !== ''}
          corDe={ag => corDoAg(ag, categoriasCustom)}
          servicosDe={nomesServicosDoAg}
          podeEditar={b => podeEditarBloqueio(b, podeAprovarBloqueios, meuUserId)}
          onAbrir={ag => setAgSemanaId(ag.id)}
          onEditarBloqueio={setBloqueioEditar}
          onAbrirDia={d => { selecionarDia(d); setView('timeline'); }}
          onAgendar={({ dia, hora, profId }) => {
            if (profId !== meuUserId && !podeOutras) {
              showErro('Você só pode agendar na sua própria agenda. Fale com a dona ou a gestora.');
              return;
            }
            selecionarDia(dataDoDia(dia)); setModalParams({ hora, profId }); setModal(true);
          }}
        />
      ) : view === 'timeline' ? (
        <TimelineView
          ags={agsDaTela}
          vespera={vespera}
          bloqueios={bloqueiosDaLista}
          profissionaisEmpresa={profissionaisNaTela}
          filtro={filtro}
          loading={loading}
          empresaId={empresaId ?? ''}
          categoriasCustom={categoriasCustom}
          onStatus={mudarStatus}
          dataSel={dataSel}
          onEditar={ag => setAgEditar(ag)}
          onNovo={({ hora, profId }) => {
            // Sem a permissão, o modal travaria a profissional nela mesma em silêncio — avisa em vez disso.
            if (profId && profId !== meuUserId && !podeOutras) {
              showErro('Você só pode agendar na sua própria agenda. Fale com a dona ou a gestora.');
              return;
            }
            setModalParams({ hora, profId }); setModal(true);
          }}
          onEditarBloqueio={setBloqueioEditar}
          onPedirRemoverBloqueio={setBloqueioParaRemover}
          onAvisoBloqueio={showErro}
          meuUserId={meuUserId}
          podeAlterar={podeAlterarAg}
        />
      ) : (
        <>
          {/* Mês: calendário centralizado + lista abaixo */}
          <div className="flex justify-center mb-6">
          <div className="bg-surface border border-border rounded-[10px] p-4 sm:p-5 w-full max-w-md">
            <div className="flex items-center justify-center gap-3 mb-4">
              <button type="button" aria-label="Mês anterior" onClick={() => navMes(-1)} className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition">
                <ChevronLeft size={16}/>
              </button>
              <span className="text-sm font-semibold text-text-2 capitalize w-36 text-center">
                {format(dataSel, 'MMMM yyyy', { locale: ptBR })}
              </span>
              <button type="button" aria-label="Próximo mês" onClick={() => navMes(1)} className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition">
                <ChevronRight size={16}/>
              </button>
            </div>
            {erroMes && (
              <div role="alert" className="mb-3 rounded-xl bg-red-soft text-red text-xs font-semibold px-3 py-2">
                {erroMes} As marcas do calendário podem estar incompletas.
              </div>
            )}
            <MesView mes={dataSel} agsPorDia={agsMes} diasBloqueados={diasBloqueadosMes} diaSel={dataSel} onDiaClick={selecionarDia}/>
          </div>
          </div>
          <ListaDia ags={agsDaLista} bloqueios={bloqueiosDaLista} loading={loading} dataSel={dataSel} empresaId={empresaId ?? ''} onNovo={() => setModal(true)} onStatus={mudarStatus} onEditar={ag => setAgEditar(ag)} podeAlterar={podeAlterarAg} nomeProfissional={nomeProfissional} meuUserId={meuUserId} podeAprovar={podeAprovarBloqueios} onEditarBloqueio={setBloqueioEditar} onPedirRemoverBloqueio={setBloqueioParaRemover} categoriasCustom={categoriasCustom}/>
        </>
      )}

      {/* Modal novo/editar agendamento */}
      {(modal || agEditar) && empresaId && (
        <NovoAgModal
          data={agEditar ? parseISO(agEditar.data_hora_inicio) : dataSel}
          empresaId={empresaId}
          horaInicial={modalParams.hora}
          profIdInicial={modalParams.profId}
          meuUserId={meuUserId}
          onClose={() => { setModal(false); setAgEditar(null); setModalParams({}); }}
          onSalvo={dia => {
            setModal(false);
            setAgEditar(null);
            setModalParams({});
            if (!isSameDay(dia, dataSel)) {
              selecionarDia(dia);
              // A mesma semana não troca a chave da consulta. Nos demais casos o efeito recarrega.
              if (porSemana && semana.some(d => isSameDay(d, dia))) recarregarDia();
            } else {
              recarregarDia();
              recarregarMes();
            }
          }}
          onExcluido={() => {
            setModal(false);
            setAgEditar(null);
            setModalParams({});
            recarregarDia();
            recarregarMes();
          }}
          agEditar={agEditar ?? undefined}
        />
      )}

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
            if (b.situacao === 'pendente') showErro('Pedido de bloqueio enviado para aprovação.');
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
          <DetalheDaSemana ag={ag} empresaId={empresaId ?? ''} cor={corDoAg(ag, categoriasCustom)} podeAlterar={podeAlterarAg(ag)}
            onStatus={mudarStatus} onEditar={setAgEditar} onClose={() => setAgSemanaId(null)}/>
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
            className="flex-1 h-10 rounded-xl text-white text-sm font-bold transition disabled:opacity-40"
            style={{ background: 'var(--color-amber)', boxShadow: '0 4px 14px rgba(166,90,27,0.25)' }}>
            {salvando ? 'Salvando...' : 'Salvar avaliação'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}
