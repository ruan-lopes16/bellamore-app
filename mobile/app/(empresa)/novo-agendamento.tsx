/**
 * @file novo-agendamento.tsx
 * Agendar e editar um horário. Quatro escolhas (quem vem, o que vai fazer, com quem e quando) no topo;
 * o resto é opcional e fica embaixo: valor e duração, pacote, pagamento e recado.
 */
import { useState, useMemo, useEffect, useRef } from 'react';
import { View, Text, StatusBar, Alert } from 'react-native';
import { router, useLocalSearchParams, useSegments } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { TriangleAlert } from 'lucide-react-native';
import { entrada } from '@/lib/movimento';
import { Botao, CampoTexto, F, Nota, Opcoes, Painel, Selo } from '@/components/Pecas';
import { Alternar, Entrada, Grupo, PeDaTela, TelaFormulario } from '@/components/Formulario';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { ObservacoesDoHorario } from '@/components/observacoes/LeituraObservacao';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { useDiasComAgendamento, useProfissionais } from '@/hooks/useAgenda';
import { useServicosEmpresa } from '@/hooks/useServicosEmpresa';
import { useClientes } from '@/hooks/useClientes';
import { filtrarClientes } from '@shared/clientes-segmentos';
import { supabase } from '@/lib/supabase';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import SuccessCheck from '@/components/SuccessCheck';
import LinhasServicoEditor, {
  linhaDoServico, linhaVazia, novaChaveLinha, valorParaCampo, duracaoDigitada,
  type LinhaServicoForm,
} from '@/components/agenda/LinhasServicoEditor';
import {
  CadastroRapido, EscolhaFeita, EscolherCliente, EscolherProfissional, EscolherServico, PassoAgendar, type ServicoOpcao,
} from '@/components/agenda/PassosAgendar';
import { PacoteDoHorario } from '@/components/agenda/PacoteDoHorario';
import { FaixaSemana } from '@/components/agenda/FaixaSemana';
import SeletorHorario, { horaValida } from '@/components/agenda/SeletorHorario';
import {
  montarAgendamento, horariosDoDia, janelaDoDia, conflitosDeHorario, instanteNoPassado,
  linhasIniciaisEdicao, msgConflito,
  AVISO_HORARIO_PASSADO, MSG_HORARIO_PASSADO, MSG_CONCLUIDO_COM_COMANDA, msgBloqueio, valorDigitadoValido, instanteBRT,
} from '@shared/agenda';
import { horariosLivres, impedimentoParaMover } from '@shared/agenda-horarios';
import { juntarContagens, mesesDaSemana } from '@shared/agenda-grade';
import { bloqueioEmConflito, type BlocoParaChecagem } from '@shared/bloqueios';
import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { invalidarAgenda as invalidarChavesAgenda } from '@shared/agenda-consultas';
import {
  chaveDiaBRT, horaBRT, hojeBRT, instanteMs, limitesDias, rotuloDiaCurto,
} from '@shared/periodos';
import { parseValorBR } from '@shared/comanda-fechamento';
import { buildTaxaReservaInsert, validarPagamentoAdiantado } from '@shared/taxa-reserva';
import { buildCreditoSaldoInsert, validadePadrao, MSG_VALIDADE_INVALIDA } from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, lancarCredito } from '@shared/saldo-cliente-consultas';
import { valorTaxaReservaSugerida } from '@shared/taxas-atendimento';
import { formatarDuracao } from '@shared/dominio';
import { primeiroNome } from '@shared/saudacao';
import { maskPhone } from '@shared/mascaras';
import { nomeClienteValido, erroTelefoneCliente } from '@shared/clientes';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { novoUuid } from '@shared/uuid';
import {
  calcularPacotesAtivosCliente, pacotesDoAtendimento, pacoteCobreAtendimento, AVISO_PACOTE_PARCIAL, AVISO_PACOTE_FORA_DA_DATA,
  MOTIVO_SALVAR_PACOTE_PARCIAL, type PacoteClienteOpt,
} from '@shared/pacotes';
import { carregarCandidatosVinculo, carregarCatalogoPacotes, type PacoteCatalogo } from '@shared/pacotes-consultas';
import { VenderPacoteSheet } from '@/components/pacotes/VenderPacoteSheet';
import { avisoVendaPacoteAgenda, type ResultadoVendaPacote } from '@shared/pacotes-venda';

// ── Constantes ───────────────────────────────────────────────

import { comTemaDoUsuario, useTema } from '@/lib/tema';

type MetodoPagTaxa = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'cortesia';
/** Formas de pagamento da taxa de reserva quando marcada como já cobrada — mesmas 5 opções de `pagamentos.metodo` usadas no checkout da comanda. */
const METODOS_TAXA: { key: MetodoPagTaxa; label: string }[] = [
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'pix',      label: 'Pix' },
  { key: 'credito',  label: 'Crédito' },
  { key: 'debito',   label: 'Débito' },
  { key: 'cortesia', label: 'Cortesia' },
];

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

// ── Helpers ──────────────────────────────────────────────────

/** Pergunta Sim/Voltar; resolve true só se a pessoa confirmar. */
function confirmarAlerta(titulo: string, mensagem: string, confirmar: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(titulo, mensagem, [
      { text: 'Voltar', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmar, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}


/** Atendimento carregado para edição (`?id=`). */
type AgEdicao = {
  id: string; profissional_id: string; servico_id: string | null;
  data_hora_inicio: string; data_hora_fim: string;
  valor: number | null; observacao: string | null; status: string;
  comanda_id: string | null; pacote_cliente_id: string | null;
  cliente: { id: string; nome: string; telefone: string | null } | null;
  profissional: { id: string; nome: string } | null;
  servico: { id: string; nome: string; preco: number; duracao_minutos: number } | null;
  agendamento_servicos: { servico_id: string; valor: number; duracao_minutos: number; ordem: number; servico: { nome: string; preco: number } | null }[] | null;
};

/** As quatro escolhas, na ordem em que a tela pede. */
type Passo = 'cliente' | 'servico' | 'profissional' | 'horario';

// ── Tela principal ───────────────────────────────────────────

/**
 * Criar e editar agendamento (igual ao modal do web). Parâmetros:
 * `?id=` edição · `?data=AAAA-MM-DD` · `?hora=HH:MM` (ISO completo também é aceito) ·
 * `?profissional=<user_id>` · `?clienteId=`.
 */
function NovoAgendamento() {
  const { C, escuro } = useTema();
  const insets = useSafeAreaInsets();
  const { empresaAtiva, user } = useAuthStore();
  const { pode } = usePermissoes();
  // Entrando pela área da profissional a tela fica travada nela mesma, mesmo com 'agenda.gerenciar_outras'.
  const naAreaProfissional = useSegments()[0] === '(profissional)';
  const podeOutras = pode('agenda.gerenciar_outras') && !naAreaProfissional;
  const podeCadastrarCliente = pode('clientes.cadastrar');
  const podeVenderPacote = pode('pacotes.vender');
  const params = useLocalSearchParams<{ id?: string; clienteId?: string; data?: string; hora?: string; profissional?: string }>();
  const editId = typeof params.id === 'string' && params.id ? params.id : null;
  const empresaId = empresaAtiva?.id;
  const queryClient = useQueryClient();

  // Config de taxa de reserva da empresa
  const taxaReservaAtiva    = empresaAtiva?.taxa_reserva_ativa ?? false;
  const taxaReservaModo     = (empresaAtiva?.taxa_reserva_modo as 'percentual' | 'fixo') ?? 'percentual';
  const taxaReservaCfgValor = Number(empresaAtiva?.taxa_reserva_valor ?? 0);

  // Dia e hora iniciais (em Brasília). `?hora=` com ISO completo é o formato antigo da agenda.
  const inicial = useMemo(() => {
    const h = typeof params.hora === 'string' ? params.hora : '';
    if (h.includes('T')) return { dia: chaveDiaBRT(h), hora: horaBRT(h) };
    const dia = typeof params.data === 'string' && RE_DIA.test(params.data) ? params.data : hojeBRT();
    return { dia, hora: horaValida(h) ? h : null };
  }, []);

  // Estado do formulário
  const [clienteSelecionado, setClienteSelecionado] = useState<{ id: string; nome: string; telefone?: string | null } | null>(null);
  const [linhas, setLinhas]                         = useState<LinhaServicoForm[]>(() => [linhaVazia()]);
  const [duracaoTxt, setDuracaoTxt]                 = useState('');
  const [profSelecionado, setProfSelecionado]       = useState<{ id: string; nome: string } | null>(null);
  const [dataChave, setDataChave]                   = useState<string>(inicial.dia);
  const [hora, setHora]                             = useState<string | null>(inicial.hora);
  // `cobrarTaxaReserva`: "Cobrar taxa de reserva neste atendimento" (padrão ligado quando a chave
  // da empresa está ligada). Desligado, nenhuma linha de `taxas_reserva` é criada.
  const [cobrarTaxaReserva, setCobrarTaxaReserva] = useState(true);
  const [taxaReserva, setTaxaReserva]             = useState('');
  const [taxaReservaEditada, setTaxaReservaEditada] = useState(false);
  const [taxaReservaCobrada, setTaxaReservaCobrada] = useState(false);
  const [taxaReservaMetodo, setTaxaReservaMetodo]   = useState<MetodoPagTaxa | null>(null);
  // "Cliente pagou adiantado?" (igual ao web): nasce com o total (tudo pago) até a pessoa digitar.
  const [pagouAdiantado, setPagouAdiantado]     = useState(false);
  const [valorAdiantado, setValorAdiantado]     = useState('');
  const [adiantadoEditado, setAdiantadoEditado] = useState(false);
  const [metodoAdiantado, setMetodoAdiantado]   = useState<MetodoPagTaxa | null>(null);
  // Validade do crédito do adiantado (dias; null = não expira): nasce da configuração da empresa.
  // 0 = campo vazio/inválido (a tela barra ao salvar); `validadeTexto` guarda o que a pessoa digita.
  const diasPadraoSaldo = validadePadrao({
    saldo_expira_ativo: empresaAtiva?.saldo_expira_ativo ?? false, saldo_validade_dias: empresaAtiva?.saldo_validade_dias ?? null,
  });
  const [validadeAdiantado, setValidadeAdiantado] = useState<number | null>(diasPadraoSaldo);
  const [validadeTexto, setValidadeTexto] = useState(diasPadraoSaldo ? String(diasPadraoSaldo) : '90');
  const validadeEditadaRef = useRef(false);
  // A empresa do store muda (Configurações salvas, releitura ao focar): o padrão acompanha,
  // a não ser que a pessoa já tenha mexido na validade desta tela.
  useEffect(() => {
    if (validadeEditadaRef.current) return;
    setValidadeAdiantado(diasPadraoSaldo);
    if (diasPadraoSaldo) setValidadeTexto(String(diasPadraoSaldo));
  }, [diasPadraoSaldo]);
  const [saldoCliente, setSaldoCliente] = useState(0);
  const [obs, setObs]           = useState('');
  const [salvando, setSalvando] = useState(false);
  const [sucesso, setSucesso] = useState<{ clienteNome: string; servicoNome: string; profNome: string; inicioIso: string; fimIso: string } | null>(null);
  const [avisoTaxaReserva, setAvisoTaxaReserva] = useState('');
  // Criação que gravou o agendamento mas falhou nos serviços: a nova tentativa só regrava os
  // serviços desse id (nunca cria um segundo agendamento nem uma segunda taxa).
  const [idCriado, setIdCriado] = useState<string | null>(null);
  const [preenchidoEdit, setPreenchidoEdit] = useState(false);

  // Pacote do cliente (vincular sessão existente) ou vender um pacote novo pelo VenderPacoteSheet
  // (venda única, padrão "Cobrar na comanda"). A venda grava na hora (função vender_pacote, sem
  // duplicar na nova tentativa) e o atendimento é vinculado ao pacote vendido (`r.pacoteClienteId`).
  const [pacotesCliente,  setPacotesCliente]  = useState<PacoteClienteOpt[]>([]);
  const [pacoteClienteId, setPacoteClienteId] = useState('');
  const [pacotesCatalogo, setPacotesCatalogo] = useState<PacoteCatalogo[]>([]);
  const [vendendoPacoteId, setVendendoPacoteId] = useState<string | null>(null);
  // Pacote vendido agora: fica vinculado mesmo fora da lista de elegíveis (ex.: combo).
  const [pacoteVendido, setPacoteVendido] = useState<{ id: string; nome: string; clienteId: string } | null>(null);
  const pacoteVendidoIdRef = useRef<{ id: string; clienteId: string } | null>(null);
  const pacoteClienteIdRef = useRef('');
  const [avisoPacote, setAvisoPacote] = useState('');
  const [erroPacotes, setErroPacotes] = useState('');
  const [recargaPacotes, setRecargaPacotes] = useState(0);

  // Etapa aberta: `undefined` = a primeira que falta (o normal); `null` = nenhuma; ou a que a pessoa tocou.
  const [passoTocado, setPasso] = useState<Passo | null | undefined>(undefined);
  const [buscaCliente, setBuscaCliente] = useState('');

  // Cadastro rápido de cliente novo, sem sair do agendamento
  const [criandoCliente, setCriandoCliente]         = useState(false);
  const [novoClienteNome, setNovoClienteNome]       = useState('');
  const [novoClienteTelefone, setNovoClienteTelefone] = useState('');
  const [salvandoCliente, setSalvandoCliente]       = useState(false);
  const [clienteCriadoFlash, setClienteCriadoFlash] = useState(false);

  // Dados
  const { data: baseClientes, isLoading: carregandoClientes, isError: erroClientes, error: erroClientesObj, refetch: recarregarClientes } = useClientes();
  // Sem busca, quem veio por último aparece primeiro.
  const clientes = useMemo(() => {
    const agregados = baseClientes?.agregados ?? new Map();
    const lista = filtrarClientes(baseClientes?.clientes ?? [], agregados, 'todas', buscaCliente, hojeBRT());
    if (buscaCliente.trim()) return lista;
    const ultima = (id: string) => agregados.get(id)?.ultimaVisita ?? '';
    return [...lista].sort((a, b) => ultima(b.id).localeCompare(ultima(a.id)));
  }, [baseClientes, buscaCliente]);
  const { data: todasProfissionais = [] } = useProfissionais();
  const { data: servicos = [] }     = useServicosEmpresa();

  // Atendimento em edição (?id=)
  const { data: agEdit, isLoading: carregandoEdit, error: erroEdit } = useQuery({
    queryKey: ['agendamento-editar', empresaId, editId],
    enabled: !!editId && !!empresaId,
    staleTime: 0,
    queryFn: async (): Promise<AgEdicao | null> => {
      const { data, error } = await supabase.from('agendamentos')
        .select(`id, profissional_id, servico_id, data_hora_inicio, data_hora_fim, valor, observacao, status,
          comanda_id, pacote_cliente_id,
          cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
          profissional:users!agendamentos_profissional_id_fkey(id, nome),
          servico:servicos(id, nome, preco, duracao_minutos),
          agendamento_servicos(servico_id, valor, duracao_minutos, ordem, servico:servicos(nome, preco))`)
        .eq('id', editId!)
        .eq('empresa_id', empresaId!)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as unknown as AgEdicao | null;
    },
  });

  // Atendimentos e bloqueios do dia: a janela de horários (`janelaDoDia`), os horários livres e o aviso
  // de horário ocupado. Sem a resposta do banco não sugere nada: a conferência ao salvar continua valendo.
  const { data: diaCarregado } = useQuery({
    queryKey: ['agendar-janela', empresaId, dataChave],
    enabled: !!empresaId,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const l = limitesDias(dataChave, dataChave);
      const [ags, bls] = await Promise.all([
        supabase.from('agendamentos')
          .select('id, profissional_id, status, data_hora_inicio, data_hora_fim, cliente:clientes!agendamentos_cliente_id_fkey(nome)')
          .eq('empresa_id', empresaId!)
          .lt('data_hora_inicio', l.endIso).gt('data_hora_fim', l.startIso)
          .not('status', 'in', '("cancelado","faltou")'),
        supabase.from('agenda_bloqueios')
          .select('escopo, profissional_id, situacao, motivo, titulo, data_inicio, data_fim')
          .eq('empresa_id', empresaId!)
          .lt('data_inicio', l.endIso).gt('data_fim', l.startIso),
      ]);
      if (ags.error || bls.error) throw ags.error ?? bls.error;
      return {
        ags: ((ags.data ?? []) as any[]).map((a) => ({
          id: a.id as string, status: a.status as string, data_hora_inicio: a.data_hora_inicio as string, data_hora_fim: a.data_hora_fim as string,
          cliente: a.cliente as { nome: string } | null, profissional: { id: a.profissional_id as string },
        })),
        bloqueios: (bls.data ?? []) as BlocoParaChecagem[],
      };
    },
  });
  const horarios = useMemo(() => horariosDoDia(janelaDoDia([
    ...(diaCarregado?.ags ?? []).map((a) => ({ inicio: a.data_hora_inicio, fim: a.data_hora_fim })),
    ...(diaCarregado?.bloqueios ?? []).map((b) => ({ inicio: b.data_inicio, fim: b.data_fim })),
  ])), [diaCarregado]);
  // Os horários livres partem de quando a tela abriu; se passar da hora, o salvar pergunta.
  const [abertoEm] = useState(() => Date.now());
  // Sem enxergar a agenda da pessoa, um horário ocupado apareceria como livre.
  const veAgendaDe = (profId: string) => profId === user?.id || pode('agenda.ver_equipe');
  const mesesVistos = mesesDaSemana(dataChave);
  const agendaVista = profSelecionado && veAgendaDe(profSelecionado.id) ? profSelecionado.id : '';
  const { data: contagem1 } = useDiasComAgendamento(mesesVistos[0], agendaVista);
  const { data: contagem2 } = useDiasComAgendamento(mesesVistos[mesesVistos.length - 1], agendaVista);

  // Sem 'agenda.gerenciar_outras' só aparece a própria pessoa (o banco recusa gravar para outra).
  const profissionais = useMemo(
    () => {
      if (podeOutras) return todasProfissionais;
      const eu = todasProfissionais.find((p) => p.id === user?.id)
        ?? (user ? { id: user.id, nome: user.nome, foto_url: user.foto_url ?? undefined } : null);
      return eu ? [eu] : [];
    },
    [podeOutras, todasProfissionais, user],
  );
  useEffect(() => {
    if (editId || profSelecionado || profissionais.length === 0) return;
    if (!podeOutras) { setProfSelecionado({ id: profissionais[0].id, nome: profissionais[0].nome }); return; }
    const pedida = typeof params.profissional === 'string' ? profissionais.find((p) => p.id === params.profissional) : null;
    if (pedida) setProfSelecionado({ id: pedida.id, nome: pedida.nome });
  }, [editId, podeOutras, profissionais, profSelecionado, params.profissional]);

  // Preenche o formulário com o atendimento em edição (uma vez).
  useEffect(() => {
    if (!agEdit || preenchidoEdit) return;
    const ordenadas = [...(agEdit.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem);
    const base = linhasIniciaisEdicao(
      {
        servico_id: agEdit.servico_id, profissional_id: agEdit.profissional_id,
        valor: agEdit.valor, duracao_min: agEdit.servico?.duracao_minutos ?? null,
      },
      ordenadas.map((s) => ({
        servico_id: s.servico_id, profissional_id: agEdit.profissional_id,
        valor: Number(s.valor), duracao_min: s.duracao_minutos,
      })),
    );
    const info = (id: string) => {
      const doJoin = ordenadas.find((s) => s.servico_id === id)?.servico
        ?? (agEdit.servico?.id === id ? agEdit.servico : null);
      const doCatalogo = servicos.find((s) => s.id === id);
      return { nome: doCatalogo?.nome ?? doJoin?.nome ?? 'Serviço', preco: doCatalogo?.preco ?? doJoin?.preco ?? null };
    };
    setLinhas(base.length > 0
      ? base.map((l) => {
          const i = info(l.servico_id);
          return {
            uid: novaChaveLinha(), servico_id: l.servico_id, nome: i.nome, preco: Number(i.preco ?? l.valor),
            valor: valorParaCampo(l.valor), duracao: l.duracao_min > 0 ? String(l.duracao_min) : '',
          };
        })
      : [linhaVazia()]);
    // Mantém o fim atual do atendimento: se a duração real difere da soma das linhas, ela vira a duração editada.
    const real = Math.round((instanteMs(agEdit.data_hora_fim) - instanteMs(agEdit.data_hora_inicio)) / 60000);
    const soma = base.reduce((s, l) => s + (l.duracao_min || 0), 0);
    setDuracaoTxt(real > 0 && real !== soma ? String(real) : '');
    setDataChave(chaveDiaBRT(agEdit.data_hora_inicio));
    setHora(horaBRT(agEdit.data_hora_inicio));
    if (agEdit.cliente) setClienteSelecionado({ id: agEdit.cliente.id, nome: agEdit.cliente.nome, telefone: agEdit.cliente.telefone });
    setProfSelecionado({ id: agEdit.profissional_id, nome: agEdit.profissional?.nome ?? 'Profissional' });
    setObs(agEdit.observacao ?? '');
    setPacoteClienteId(agEdit.pacote_cliente_id ?? '');
    setPreenchidoEdit(true);
  }, [agEdit, preenchidoEdit, servicos]);

  // Catálogo de pacotes (uma vez, por empresa; carga paginada única, igual à tela Pacotes).
  // Os chips oferecem só os ativos (o VenderPacoteSheet também filtra).
  useEffect(() => {
    if (!empresaId) return;
    let vivo = true;
    carregarCatalogoPacotes(supabase, empresaId)
      .then(lista => { if (vivo) setPacotesCatalogo(lista.filter(p => p.ativo)); })
      .catch(e => {
        if (!vivo) return;
        setErroPacotes(mensagemErroBanco(e as { code?: string; message?: string }, 'carregar os pacotes'));
      });
    return () => { vivo = false; };
  }, [empresaId]);

  pacoteClienteIdRef.current = pacoteClienteId;

  // Pacotes ativos do cliente selecionado. Carga única (paginada, inclui os "a cobrar") e regra única
  // de elegibilidade (validade pelo último dia em Brasília, combo fora, saldo de sessões) — a mesma
  // da Comanda e do web.
  useEffect(() => {
    setAvisoPacote((a) => (a === AVISO_PACOTE_FORA_DA_DATA ? '' : a));
    if (!clienteSelecionado || !empresaId) { setPacotesCliente([]); setErroPacotes(''); return; }
    const pacoteOriginal = agEdit?.pacote_cliente_id ?? null;
    const clienteId = clienteSelecionado.id;
    // Nunca mostra a lista do dia anterior enquanto a nova carrega.
    setPacotesCliente([]);
    let vivo = true;
    carregarCandidatosVinculo(supabase, empresaId, clienteId)
      .then(rows => {
        if (!vivo) return;
        const opts = calcularPacotesAtivosCliente(rows, dataChave);
        setPacotesCliente(opts);
        setErroPacotes('');
        // Na edição, o pacote já vinculado ao atendimento nunca é desvinculado em silêncio. O pacote
        // vendido agora também fica (combo não entra na lista de elegíveis).
        const vendido = pacoteVendidoIdRef.current;
        const atual = pacoteClienteIdRef.current;
        const mantido = !!atual && (atual === pacoteOriginal || (vendido?.clienteId === clienteId && atual === vendido.id));
        // Pacote escolhido agora que não vale na data escolhida: sai da seleção, mas avisa (nunca em
        // silêncio). O original da edição e o vendido agora ficam selecionados (decisão do dono, 04/11).
        if (atual && !mantido && !opts.some((o) => o.id === atual)) setAvisoPacote(AVISO_PACOTE_FORA_DA_DATA);
        setPacoteClienteId(prev => opts.some(o => o.id === prev)
          || (!!prev && (prev === pacoteOriginal || (vendido?.clienteId === clienteId && prev === vendido.id))) ? prev : '');
      })
      .catch(e => {
        if (!vivo) return;
        // Erro de carga: mantém o vínculo escolhido (nunca desvincula em silêncio) e avisa.
        setErroPacotes(mensagemErroBanco(e as { code?: string; message?: string }, 'carregar os pacotes da cliente'));
      });
    return () => { vivo = false; };
  }, [clienteSelecionado?.id, empresaId, agEdit?.pacote_cliente_id, recargaPacotes, dataChave]);

  // Escolheu outro pacote: o aviso de "não vale nesta data" já foi atendido.
  useEffect(() => {
    if (pacoteClienteId) setAvisoPacote((a) => (a === AVISO_PACOTE_FORA_DA_DATA ? '' : a));
  }, [pacoteClienteId]);

  // A7: o pacote só vale se cobrir TODOS os serviços escolhidos. Sem serviço escolhido ainda, todos
  // aparecem (escolher o pacote preenche os serviços). O pacote já vinculado na edição (e o vendido
  // agora) nunca some nem é desvinculado em silêncio.
  const { disponivel: temObsPorServico } = useModelosObs();
  const servicoIdsForm = linhas.map((l) => l.servico_id).filter(Boolean) as string[];
  const pacoteFixoId = (id: string) => id === (agEdit?.pacote_cliente_id ?? '') || id === pacoteVendido?.id;
  const { elegiveis: pacotesCobrem, temParcial: pacoteTemParcial } =
    servicoIdsForm.length === 0
      ? { elegiveis: pacotesCliente, temParcial: false }
      : pacotesDoAtendimento(pacotesCliente, servicoIdsForm);
  const pacotesOpcoes = pacotesCliente.filter((p) => pacotesCobrem.some((c) => c.id === p.id) || pacoteFixoId(p.id));
  // Pacote "fixo" (já vinculado na edição ou vendido agora) que deixou de cobrir os serviços: nunca é
  // desvinculado em silêncio — mostra o aviso e bloqueia salvar até remover o pacote ou ajustar os
  // serviços. Fora da lista carregada não dá para saber a cobertura (comportamento anterior). Igual ao web.
  const pacoteSelecionado = pacotesCliente.find((x) => x.id === pacoteClienteId);
  const pacoteFixoParcial = !!pacoteSelecionado && pacoteFixoId(pacoteSelecionado.id)
    && servicoIdsForm.length > 0 && !pacoteCobreAtendimento(pacoteSelecionado, servicoIdsForm);
  // Um aviso só: pacote fixo parcial > aviso de ação (avisoPacote) > "nenhum pacote cobre tudo".
  const avisoPacoteExibido = pacoteFixoParcial
    ? AVISO_PACOTE_PARCIAL
    : avisoPacote || (pacotesOpcoes.length === 0 && pacoteTemParcial ? AVISO_PACOTE_PARCIAL : '');

  // Mudou os serviços e o pacote escolhido deixou de cobrir: desliga o pacote e avisa. Quando volta a
  // cobrir (ou a pessoa escolhe outro pacote), o aviso de pacote parcial some.
  useEffect(() => {
    const limpaAviso = () => setAvisoPacote((a) => (a === AVISO_PACOTE_PARCIAL ? '' : a));
    if (servicoIdsForm.length === 0) { limpaAviso(); return; }
    if (pacoteClienteId && !pacoteFixoId(pacoteClienteId)) {
      const p = pacotesCliente.find((x) => x.id === pacoteClienteId);
      if (p && !pacotesDoAtendimento([p], servicoIdsForm).elegiveis.length) {
        setPacoteClienteId('');
        setAvisoPacote(AVISO_PACOTE_PARCIAL);
        return;
      }
    }
    if (pacoteClienteId || pacotesDoAtendimento(pacotesCliente, servicoIdsForm).elegiveis.length > 0) limpaAviso();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, pacotesCliente, pacoteClienteId]);

  // Pré-seleciona cliente se veio de clienteId
  const clientePreSelecionado = params.clienteId;
  useEffect(() => {
    if (editId || !clientePreSelecionado || clientes.length === 0 || clienteSelecionado) return;
    const c = clientes.find((x) => x.id === clientePreSelecionado);
    if (c) setClienteSelecionado({ id: c.id, nome: c.nome, telefone: c.telefone });
  }, [editId, clientePreSelecionado, clientes, clienteSelecionado]);

  // Montagem (valor total, duração, fim) pela regra única de shared/agenda.
  const linhasPreenchidas = linhas.filter((l) => l.servico_id);
  const duracaoEditadaMin = duracaoTxt.trim() === '' ? null : duracaoDigitada(duracaoTxt);
  const inicioIso = hora && horaValida(hora) ? instanteBRT(dataChave, hora) : null;
  const montado = montarAgendamento({
    linhas: linhasPreenchidas.map((l) => ({
      servico_id: l.servico_id, profissional_id: profSelecionado?.id ?? '',
      valor: l.valor, duracao_min: duracaoDigitada(l.duracao) ?? 0, preco: l.preco,
    })),
    inicioIso: inicioIso ?? instanteBRT(dataChave, '00:00'),
    duracaoEditadaMin,
  });
  const valorTotal = montado.valorTotal;

  // Taxa de reserva sugerida sobre o total, recalculada até a pessoa digitar um valor próprio.
  useEffect(() => {
    if (!taxaReservaAtiva || taxaReservaEditada || editId) return;
    const sugerido = valorTaxaReservaSugerida({ ativa: true, modo: taxaReservaModo, valor: taxaReservaCfgValor }, valorTotal);
    setTaxaReserva(sugerido > 0 ? valorParaCampo(sugerido) : '');
  }, [valorTotal, taxaReservaAtiva, taxaReservaEditada, taxaReservaModo, taxaReservaCfgValor, editId]);

  // Saldo que a cliente já tem (mostrado junto do adiantado). Erro → 0, sem quebrar.
  const reqSaldoRef = useRef(0);
  const clienteSaldoId = clienteSelecionado?.id ?? '';
  useEffect(() => {
    const req = ++reqSaldoRef.current;
    if (!clienteSaldoId) { setSaldoCliente(0); return; }
    carregarSaldoDisponivel(supabase, clienteSaldoId)
      .then(v => { if (req === reqSaldoRef.current) setSaldoCliente(v); })
      .catch(() => { if (req === reqSaldoRef.current) setSaldoCliente(0); });
  }, [clienteSaldoId]);

  // Pagamento adiantado: padrão = total do atendimento (tudo pago), até a pessoa mudar o valor.
  useEffect(() => {
    if (!pagouAdiantado || adiantadoEditado) return;
    setValorAdiantado(valorParaCampo(valorTotal));
  }, [pagouAdiantado, adiantadoEditado, valorTotal]);

  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => router.back(), avisoTaxaReserva ? 2800 : 1500);
    return () => clearTimeout(t);
  }, [sucesso]);


  // ── Regras de bloqueio do formulário ──
  // Com o pagamento adiantado ligado, a taxa de reserva não é criada (uma linha só).
  const usaTaxaReserva = !editId && taxaReservaAtiva && cobrarTaxaReserva && !pagouAdiantado;
  const valoresOk  = linhasPreenchidas.every((l) => valorDigitadoValido(l.valor));
  const duracoesOk = linhasPreenchidas.every((l) => duracaoDigitada(l.duracao) != null);
  const duracaoTotalOk = duracaoTxt.trim() === '' || duracaoEditadaMin != null;
  const taxaOk = !usaTaxaReserva || valorDigitadoValido(taxaReserva);
  const motivoEdicaoTravada: string | null = !editId ? null
    : erroEdit ? mensagemErroBanco(erroEdit as any, 'carregar o agendamento')
    : carregandoEdit || !preenchidoEdit ? (agEdit === null ? 'Agendamento não encontrado.' : null)
    : agEdit?.comanda_id ? MSG_CONCLUIDO_COM_COMANDA
    : !podeMexerNoAgendamento(agEdit?.profissional_id, user?.id ?? '', podeOutras)
      ? 'Você não pode editar o agendamento de outra profissional.'
      : null;
  const formTravado = !!motivoEdicaoTravada || !!idCriado;
  const podeSalvar = !!(
    clienteSelecionado && profSelecionado && inicioIso &&
    linhasPreenchidas.length > 0 && montado.duracaoMin > 0 &&
    valoresOk && duracoesOk && duracaoTotalOk && taxaOk &&
    (!editId || preenchidoEdit) && !motivoEdicaoTravada &&
    !(pacoteFixoParcial && !idCriado)
  );
  const motivoNaoSalva = podeSalvar ? null
    : motivoEdicaoTravada
      ?? (!clienteSelecionado ? 'Escolha a cliente.'
      : linhasPreenchidas.length === 0 ? 'Escolha pelo menos um serviço.'
      : !profSelecionado ? 'Escolha a profissional.'
      : !inicioIso ? 'Escolha o horário.'
      : !valoresOk ? 'Corrija o valor do serviço (use 0 para cortesia).'
      : !duracoesOk || !duracaoTotalOk || montado.duracaoMin <= 0 ? 'Informe a duração em minutos.'
      : !taxaOk ? 'Corrija o valor da taxa de reserva.'
      : pacoteFixoParcial && !idCriado ? MOTIVO_SALVAR_PACOTE_PARCIAL
      : null);


  // ── Etapas ──
  const primeiraFalta: Passo | null = !clienteSelecionado ? 'cliente'
    : linhasPreenchidas.length === 0 ? 'servico'
    : !profSelecionado ? 'profissional'
    : !inicioIso ? 'horario'
    : null;
  const carregandoFormulario = !!editId && !preenchidoEdit && !motivoEdicaoTravada;
  const passo = formTravado ? null : passoTocado === undefined ? primeiraFalta : passoTocado;
  const tocarPasso = (p: Passo) => setPasso(passo === p ? null : p);

  const duracaoBusca = montado.duracaoMin || 60;
  const livresDe = (profId: string) => (diaCarregado && veAgendaDe(profId)
    ? horariosLivres(dataChave, profId, duracaoBusca, diaCarregado.ags, diaCarregado.bloqueios, abertoEm, editId ?? undefined)
    : null);
  /** O que impede o horário escolhido na agenda da pessoa (com o que já está carregado); null = livre ou sem como saber. */
  const impedimentoDe = (profId: string) => (diaCarregado && inicioIso && hora && montado.duracaoMin > 0 && veAgendaDe(profId)
    ? impedimentoParaMover(editId ?? '', montado.duracaoMin,
        { dia: dataChave, profId, ini: Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3)) }, diaCarregado.ags, diaCarregado.bloqueios)
    : null);
  function vagaDe(profId: string): string | null {
    const livres = livresDe(profId);
    if (!livres) return null;
    if (inicioIso && montado.duracaoMin > 0) return impedimentoDe(profId) ? `Sem vaga às ${hora}` : `Livre às ${hora}`;
    return livres.length > 0 ? `Livre às ${livres[0]}` : 'Sem vaga no dia';
  }

  // Aviso antes de salvar, com o que já está carregado. O salvar confere de novo no banco.
  const mudouHorario = !agEdit || (!!inicioIso && (instanteMs(inicioIso) !== instanteMs(agEdit.data_hora_inicio)
    || instanteMs(montado.fimIso) !== instanteMs(agEdit.data_hora_fim) || profSelecionado?.id !== agEdit.profissional_id));
  const impedimento = profSelecionado && mudouHorario ? impedimentoDe(profSelecionado.id) : null;
  const avisoHorario = !impedimento
    ? (inicioIso && mudouHorario && instanteNoPassado(inicioIso, Date.now()) ? AVISO_HORARIO_PASSADO : '')
    : impedimento.tipo === 'bloqueio' ? msgBloqueio(impedimento.motivo)
    : `${primeiroNome(profSelecionado!.nome)} já atende ${impedimento.cliente ?? 'outra cliente'} às ${impedimento.hora}. Você pode marcar assim mesmo.`;

  function selecionarProf(p: { id: string; nome: string }) {
    if (formTravado) return;
    setProfSelecionado({ id: p.id, nome: p.nome });
    setPasso(undefined);
  }

  function selecionarCliente(c: { id: string; nome: string; telefone?: string | null }) {
    setClienteSelecionado({ id: c.id, nome: c.nome, telefone: c.telefone });
    setBuscaCliente('');
    setPasso(undefined);
  }

  /** Serviço da etapa 2: troca o primeiro e mantém os outros do mesmo horário. */
  function selecionarServico(s: ServicoOpcao) {
    setLinhas((prev) => {
      const [primeira, ...outras] = prev;
      return [linhaDoServico(s, primeira?.uid), ...outras.filter((l) => l.servico_id && l.servico_id !== s.id)];
    });
    setPasso(undefined);
  }

  /** O que foi digitado na busca já entra no campo certo do cadastro. */
  function abrirCadastroRapido() {
    const texto = buscaCliente.trim();
    const temNumero = /\d/.test(texto);
    setNovoClienteNome(temNumero ? '' : texto);
    setNovoClienteTelefone(temNumero ? maskPhone(texto) : '');
    setCriandoCliente(true);
  }

  /** Acrescenta as linhas dos serviços do pacote (sem duplicar), igual ao web. */
  function preencherServicosDoPacote(servicoIds: string[]) {
    setLinhas((prev) => {
      const jaTem = new Set(prev.map((l) => l.servico_id).filter(Boolean));
      const novas: LinhaServicoForm[] = servicoIds
        .filter((id) => !jaTem.has(id))
        .map((id) => servicos.find((x) => x.id === id))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => linhaDoServico(s));
      if (novas.length === 0) return prev;
      return [...prev.filter((l) => l.servico_id), ...novas];
    });
  }

  function onPacoteClienteChange(opt: PacoteClienteOpt) {
    const novo = opt.id === pacoteClienteId ? '' : opt.id;
    setPacoteClienteId(novo);
    if (novo) preencherServicosDoPacote(opt.servicos.map(s => s.servico_id));
  }

  /** Escolher um pacote do catálogo abre a venda única (VenderPacoteSheet), com "Cobrar na comanda". */
  function onPacoteVenderChange(opt: PacoteCatalogo) {
    if (formTravado) return;
    setAvisoPacote('');
    setVendendoPacoteId(opt.id);
  }

  /**
   * Venda gravada: vincula o atendimento ao 1º pacote vendido (`r.pacoteClienteId`), preenche os
   * serviços do pacote e recarrega os elegíveis. Sem a 096 o id não volta: a pessoa escolhe o pacote
   * em "Pacote do cliente" depois da recarga. Igual ao web.
   */
  function onPacoteVendido(r: ResultadoVendaPacote) {
    const pac = pacotesCatalogo.find(p => p.id === r.pacoteId);
    setVendendoPacoteId(null);
    if (r.pacoteClienteId) {
      pacoteVendidoIdRef.current = { id: r.pacoteClienteId, clienteId: r.clienteId };
      setPacoteVendido({ id: r.pacoteClienteId, nome: pac?.nome ?? 'Pacote', clienteId: r.clienteId });
      setPacoteClienteId(r.pacoteClienteId);
      if (pac) preencherServicosDoPacote(pac.servicos.map(s => s.servico_id));
    }
    // A venda já está gravada: com "Cobrar na comanda" o pacote fica a cobrar mesmo sem salvar o
    // agendamento (aparece na próxima comanda; pode ser excluído em Pacotes). Texto único (shared).
    setAvisoPacote(avisoVendaPacoteAgenda(r));
    setRecargaPacotes(n => n + 1);
  }

  async function salvarNovoCliente() {
    if (!nomeClienteValido(novoClienteNome) || !empresaAtiva?.id) return;
    const erroTel = erroTelefoneCliente(novoClienteTelefone);
    if (erroTel) { Alert.alert('Telefone', erroTel); return; }
    setSalvandoCliente(true);

    const { data: nova, error: errNova } = await supabase.from('clientes').insert({
      empresa_id: empresaAtiva.id,
      nome: novoClienteNome.trim(),
      telefone: novoClienteTelefone.trim(),
    }).select('id, nome, telefone').single();
    setSalvandoCliente(false);
    if (errNova || !nova) { Alert.alert('Erro', mensagemErroBanco(errNova, 'cadastrar cliente')); return; }

    queryClient.invalidateQueries({ queryKey: ['clientes'] });
    selecionarCliente(nova);
    setCriandoCliente(false);
    setNovoClienteNome('');
    setNovoClienteTelefone('');
    setClienteCriadoFlash(true);
    setTimeout(() => setClienteCriadoFlash(false), 2000);
  }

  /**
   * Checagens antes de gravar, na ordem: bloqueio (recusa, mesma regra do trigger 074),
   * conflito de horário (confirma) e horário passado (confirma).
   */
  async function confirmar() {
    if (!podeSalvar || !empresaId || !inicioIso || salvando) return;
    if (pagouAdiantado && !editId && !idCriado) {
      const msg = validarPagamentoAdiantado(parseValorBR(valorAdiantado), valorTotal);
      if (msg) { Alert.alert('Pagamento adiantado', msg); return; }
      if (validadeAdiantado === 0) { Alert.alert('Pagamento adiantado', MSG_VALIDADE_INVALIDA); return; }
    }
    const profId = profSelecionado!.id;
    const fimIso = montado.fimIso;
    setSalvando(true);
    try {
      // Nova tentativa de uma criação que já gravou o agendamento: só os serviços.
      if (idCriado) { await executarSalvar(inicioIso, fimIso); return; }

      const [bls, ags] = await Promise.all([
        supabase.from('agenda_bloqueios')
          .select('escopo, profissional_id, situacao, motivo, titulo, data_inicio, data_fim')
          .eq('empresa_id', empresaId)
          .lt('data_inicio', fimIso).gt('data_fim', inicioIso),
        supabase.from('agendamentos')
          .select('id, profissional_id, data_hora_inicio, data_hora_fim, status, cliente:clientes!agendamentos_cliente_id_fkey(nome)')
          .eq('empresa_id', empresaId).eq('profissional_id', profId)
          .lt('data_hora_inicio', fimIso).gt('data_hora_fim', inicioIso),
      ]);
      if (bls.error || ags.error) {
        Alert.alert('Erro', mensagemErroBanco(bls.error ?? ags.error, 'conferir a agenda'));
        return;
      }

      // Na edição, o trigger 074 só recusa se o intervalo ou a profissional mudou.
      const mudouIntervalo = !agEdit
        || instanteMs(inicioIso) !== instanteMs(agEdit.data_hora_inicio)
        || instanteMs(fimIso) !== instanteMs(agEdit.data_hora_fim)
        || profId !== agEdit.profissional_id;
      if (mudouIntervalo) {
        const bloqueio = bloqueioEmConflito((bls.data ?? []) as BlocoParaChecagem[], profId, inicioIso, fimIso);
        if (bloqueio) { Alert.alert('Horário bloqueado', msgBloqueio(bloqueio.motivo)); return; }
      }

      const conflitos = conflitosDeHorario(
        { profissional_id: profId, inicioIso, fimIso },
        ((ags.data ?? []) as any[]).map((a) => ({
          id: a.id, profissional_id: a.profissional_id, inicio: a.data_hora_inicio, fim: a.data_hora_fim,
          status: a.status, cliente_nome: a.cliente?.nome ?? null,
        })),
        editId ?? undefined,
      );
      if (conflitos.length > 0) {
        const ok = await confirmarAlerta(
          'Conflito de horário', msgConflito(profSelecionado!.nome, horaBRT(conflitos[0].inicio)),
          editId ? 'Salvar mesmo assim' : 'Agendar mesmo assim',
        );
        if (!ok) return;
      }

      const mudouInicio = !agEdit || instanteMs(inicioIso) !== instanteMs(agEdit.data_hora_inicio);
      if (mudouInicio && instanteNoPassado(inicioIso, Date.now())) {
        const ok = await confirmarAlerta('Horário passado', MSG_HORARIO_PASSADO, 'Registrar');
        if (!ok) return;
      }

      await executarSalvar(inicioIso, fimIso);
    } finally {
      setSalvando(false);
    }
  }

  /** Grava `agendamentos` e depois `agendamento_servicos`, na mesma ordem e formato do web. */
  async function executarSalvar(inicio: string, fim: string) {
    if (!empresaId) return;
    const cliente = clienteSelecionado!;
    const prof = profSelecionado!;
    let agId = '';

    if (!idCriado) {
      // A venda de pacote já foi gravada pelo VenderPacoteSheet (venda única); aqui só o vínculo.
      const pacoteClienteIdFinal: string | null = pacoteClienteId || null;

      const cabecalho = {
        cliente_id:        cliente.id,
        profissional_id:   prof.id,
        servico_id:        montado.linhas[0].servico_id,
        data_hora_inicio:  inicio,
        data_hora_fim:     fim,
        valor:             montado.valorTotal,
        observacao:        obs.trim() || null,
        pacote_cliente_id: pacoteClienteIdFinal,
      };

      if (editId) {
        const { data: atualizados, error } = await supabase.from('agendamentos').update(cabecalho)
          .eq('id', editId).eq('empresa_id', empresaId).select('id');
        // 0 linhas sem erro = RLS recusou. Para aqui, antes de apagar/regravar os serviços.
        if (error || !atualizados || atualizados.length === 0) {
          Alert.alert('Erro', mensagemErroBanco(error ?? { code: '42501' }, 'salvar este agendamento'));
          return;
        }
        const { error: errDelLinhas } = await supabase.from('agendamento_servicos').delete().eq('agendamento_id', editId);
        if (errDelLinhas) {
          Alert.alert('Erro', mensagemErroBanco(errDelLinhas, 'salvar os serviços do agendamento'));
          return;
        }
        agId = editId;
      } else {
        // Id gerado aqui e SEM RETURNING: com "agenda.gerenciar_outras" e sem "agenda.ver_equipe" a
        // pessoa cria na agenda de outra profissional, mas não lê a linha nova — o RETURNING recusava.
        const novoAg = { id: novoUuid() };
        const { error } = await supabase.from('agendamentos').insert({
          id:         novoAg.id,
          empresa_id: empresaId,
          status:     'agendado',
          ...cabecalho,
        });
        // Bloqueio (trigger 074) e demais regras do banco chegam em português por mensagemErroBanco.
        if (error) {
          Alert.alert('Erro', mensagemErroBanco(error, 'criar agendamento'));
          return;
        }
        agId = novoAg.id;

        // Pagou adiantado: uma linha já paga com o valor informado (no lugar da taxa de reserva).
        if (pagouAdiantado) {
          const credito = buildCreditoSaldoInsert({
            empresaId, clienteId: cliente.id, valor: parseValorBR(valorAdiantado),
            metodo: metodoAdiantado === 'cortesia' ? null : metodoAdiantado,
            validadeDias: validadeAdiantado, agendamentoOrigemId: novoAg.id, userId: user?.id ?? '',
          }, new Date().toISOString());
          if (credito) {
            try { await lancarCredito(supabase, credito); }
            catch (e) {
              console.error('Erro ao registrar saldo:', e);
              setAvisoTaxaReserva('Agendamento criado, mas o pagamento adiantado não entrou no saldo. Adicione na ficha da cliente.');
            }
          }
        // Só cria a linha com o switch "Cobrar taxa de reserva neste atendimento" ligado.
        } else if (novoAg && taxaReservaAtiva && cobrarTaxaReserva) {
          const taxaReservaPayload = buildTaxaReservaInsert({
            empresaId, agendamentoId: novoAg.id,
            clienteId: cliente.id, valor: parseValorBR(taxaReserva),
            jaCobrada: taxaReservaCobrada, metodo: taxaReservaMetodo, cobrar: cobrarTaxaReserva,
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
    } else {
      // Nova tentativa: o agendamento existe; apaga o que tiver sobrado e regrava os serviços.
      const { error: errDelLinhas } = await supabase.from('agendamento_servicos').delete().eq('agendamento_id', idCriado);
      if (errDelLinhas) {
        Alert.alert('Erro', mensagemErroBanco(errDelLinhas, 'salvar os serviços do agendamento'));
        return;
      }
      agId = idCriado;
    }

    const { error: errLinhas } = await supabase.from('agendamento_servicos').insert(
      montado.linhas.map((l, i) => ({
        agendamento_id:  agId,
        servico_id:      l.servico_id,
        valor:           l.valor,
        duracao_minutos: l.duracao_min,
        ordem:           i,
        empresa_id:      empresaId,
      }))
    );
    invalidarAgenda(agId);
    if (errLinhas) {
      if (!editId) setIdCriado(agId);
      Alert.alert('Erro', `O agendamento foi salvo, mas os serviços não: ${mensagemErroBanco(errLinhas, 'salvar os serviços do agendamento')}`);
      return;
    }

    setSucesso({
      clienteNome: cliente.nome,
      servicoNome: linhasPreenchidas.map((l) => l.nome).join(' + '),
      profNome: prof.nome,
      inicioIso: inicio, fimIso: fim,
    });
  }

  function invalidarAgenda(agId: string) {
    invalidarChavesAgenda(queryClient);
    queryClient.invalidateQueries({ queryKey: ['agendar-janela'] });
    queryClient.invalidateQueries({ queryKey: ['agendamento', agId] });
    queryClient.invalidateQueries({ queryKey: ['agendamento-editar'] });
    queryClient.invalidateQueries({ queryKey: ['cliente-detalhe'] });
    invalidarFinanceiro(queryClient);
  }

  if (sucesso) {
    return (
      <View style={{ flex: 1, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: insets.top }}>
        <StatusBar barStyle={escuro ? 'light-content' : 'dark-content'} />
        <SuccessCheck size={72} />
        <MotiView from={{ translateY: 8, opacity: 0 }} animate={{ translateY: 0, opacity: 1 }} transition={entrada(150)} accessibilityLiveRegion="polite" style={{ alignItems: 'center', marginTop: 18, gap: 4 }}>
          <Text style={{ fontFamily: F.forte, fontSize: 22, letterSpacing: -0.4, color: C.text, textAlign: 'center' }}>
            {editId ? 'Agendamento atualizado!' : 'Agendamento criado!'}
          </Text>
          <Text style={{ fontFamily: F.semi, fontSize: 16, color: C.text2, textAlign: 'center' }}>{sucesso.clienteNome}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 14.5, lineHeight: 21, color: C.text3, textAlign: 'center' }}>
            {sucesso.servicoNome}, com {primeiroNome(sucesso.profNome)}{'\n'}
            {rotuloDiaCurto(chaveDiaBRT(sucesso.inicioIso))}, das {horaBRT(sucesso.inicioIso)} às {horaBRT(sucesso.fimIso)}
          </Text>
          {!!avisoTaxaReserva && <Text style={{ fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.amberTexto, textAlign: 'center', marginTop: 8 }}>{avisoTaxaReserva}</Text>}
        </MotiView>
      </View>
    );
  }

  const outrosServicos = linhasPreenchidas.length - 1;
  const servicoFavorito = clienteSelecionado ? baseClientes?.agregados.get(clienteSelecionado.id)?.servicoFavorito?.id : null;
  const listaProfissionais = profSelecionado && !profissionais.some((p) => p.id === profSelecionado.id)
    ? [...profissionais, profSelecionado] : profissionais;
  const quando = inicioIso
    ? `${dataChave === hojeBRT() ? 'Hoje' : rotuloDiaCurto(dataChave)}, ${hora}`
    : '';
  const somaLinhas = linhasPreenchidas.reduce((soma, l) => soma + (duracaoDigitada(l.duracao) ?? 0), 0);

  return (
    <TelaFormulario
      titulo={editId ? 'Editar agendamento' : 'Novo agendamento'}
      voltar={() => router.back()}
      carregando={carregandoFormulario}
      pe={(
        <PeDaTela>
          {!!motivoNaoSalva && (
            <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 18, color: primeiraFalta && !motivoEdicaoTravada ? C.text3 : C.redTexto }}>{motivoNaoSalva}</Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            {linhasPreenchidas.length > 0 && (
              <View style={{ minWidth: 92 }}>
                <Text style={{ fontFamily: F.forte, fontSize: 19, letterSpacing: -0.4, color: C.text }}>{valoresOk ? formatarMoeda(valorTotal) : '—'}</Text>
                <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{montado.duracaoMin > 0 ? formatarDuracao(montado.duracaoMin) : 'Sem duração'}</Text>
              </View>
            )}
            <Botao flex={1} cheio texto={salvando ? 'Salvando…' : idCriado ? 'Salvar serviços' : editId ? 'Salvar alterações' : 'Agendar'} onPress={confirmar} disabled={!podeSalvar || salvando} />
          </View>
        </PeDaTela>
      )}
    >
      {!!motivoEdicaoTravada && <Nota tom="rosa" icone={TriangleAlert} texto={motivoEdicaoTravada} />}
      {!!idCriado && <Nota tom="rosa" icone={TriangleAlert} texto={'O agendamento já foi criado, mas os serviços não foram gravados. Toque em "Salvar serviços" para tentar de novo.'} />}

      <Painel>
        <PassoAgendar numero={1} pergunta="Quem vem?" aberto={passo === 'cliente'} aoTocar={() => tocarPasso('cliente')} travado={formTravado}
          valor={clienteSelecionado && (
            <EscolhaFeita retrato={clienteSelecionado.nome} titulo={clienteSelecionado.nome}
              apoio={clienteCriadoFlash ? <Selo tom="verde" texto="Cadastrada agora" /> : clienteSelecionado.telefone || undefined} />
          )}>
          {criandoCliente ? (
            <CadastroRapido nome={novoClienteNome} telefone={novoClienteTelefone} aoMudarNome={setNovoClienteNome} aoMudarTelefone={(v) => setNovoClienteTelefone(maskPhone(v))}
              podeSalvar={nomeClienteValido(novoClienteNome)} salvando={salvandoCliente} aoSalvar={salvarNovoCliente} aoVoltar={() => setCriandoCliente(false)} />
          ) : (
            <EscolherCliente clientes={clientes} busca={buscaCliente} aoBuscar={setBuscaCliente} carregando={carregandoClientes}
              erro={erroClientes ? mensagemErroBanco(erroClientesObj as { code?: string; message?: string }, 'carregar as clientes') : ''}
              aoTentar={() => { recarregarClientes(); }} aoEscolher={selecionarCliente} aoCadastrar={podeCadastrarCliente ? abrirCadastroRapido : undefined} />
          )}
        </PassoAgendar>

        <PassoAgendar numero={2} pergunta="O que vai fazer?" aberto={passo === 'servico'} aoTocar={() => tocarPasso('servico')} travado={formTravado}
          valor={linhasPreenchidas.length > 0 && (
            <EscolhaFeita titulo={linhasPreenchidas[0].nome}
              apoio={outrosServicos > 0 ? `e mais ${outrosServicos} ${outrosServicos === 1 ? 'serviço' : 'serviços'}` : undefined} />
          )}>
          <EscolherServico servicos={servicos} costuma={servicoFavorito} aoEscolher={selecionarServico} />
        </PassoAgendar>

        <PassoAgendar numero={3} pergunta="Com quem?" aberto={passo === 'profissional'} aoTocar={() => tocarPasso('profissional')} travado={formTravado || (listaProfissionais.length <= 1 && !!profSelecionado)}
          valor={profSelecionado && <EscolhaFeita retrato={profSelecionado.nome} titulo={profSelecionado.nome} />}>
          <EscolherProfissional profissionais={listaProfissionais} marcada={profSelecionado?.id ?? null} livre={vagaDe} aoEscolher={selecionarProf} />
        </PassoAgendar>

        <PassoAgendar numero={4} pergunta="Quando?" aberto={passo === 'horario'} aoTocar={() => tocarPasso('horario')} travado={formTravado}
          valor={inicioIso && <EscolhaFeita titulo={quando} apoio={montado.duracaoMin > 0 ? `termina às ${horaBRT(montado.fimIso)}` : undefined} />}>
          {/* Dias passados ficam liberados: salvar pede confirmação. */}
          <View style={{ marginHorizontal: -16 }}>
            <FaixaSemana dia={dataChave} hoje={hojeBRT()} contagem={agendaVista ? juntarContagens(mesesVistos.length > 1 ? [contagem1, contagem2] : [contagem1]) : undefined} onSelecionar={setDataChave} />
          </View>
          <SeletorHorario horarios={horarios} livres={profSelecionado ? livresDe(profSelecionado.id) : null} hora={hora}
            semVaga={`Sem ${formatarDuracao(duracaoBusca)} livres neste dia, entre 8h e 20h. Escolha outro dia ou veja todos os horários.`}
            onChange={(h) => { setHora(h); if (h) setPasso(undefined); }} />
        </PassoAgendar>
      </Painel>

      {!!avisoHorario && <Nota tom={impedimento ? 'rosa' : 'ambar'} icone={TriangleAlert} texto={avisoHorario} />}

      {/* O que já está anotado desta cliente nos serviços escolhidos (115) */}
      {clienteSelecionado && servicoIdsForm.length > 0 && (
        <ObservacoesDoHorario soAviso cliente={clienteSelecionado} servicoIds={servicoIdsForm} />
      )}

      {linhasPreenchidas.length > 0 && (
        <Grupo titulo="Valor e duração">
          <LinhasServicoEditor linhas={linhas} servicos={servicos} onChange={setLinhas} desabilitado={formTravado} />
          {/* Duração total: vazia = soma das linhas; preenchida substitui a soma. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: C.linha, paddingTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.text2 }}>Duração total (min)</Text>
              <Text style={{ fontFamily: F.normal, fontSize: 13, color: duracaoTotalOk ? C.text3 : C.redTexto }}>{duracaoTotalOk ? 'Mude se o horário for maior ou menor que a soma.' : 'Informe os minutos.'}</Text>
            </View>
            <View style={{ width: 92 }}>
              <CampoTexto accessibilityLabel="Duração total em minutos" editable={!formTravado} value={duracaoTxt} onChangeText={(v) => setDuracaoTxt(v.replace(/\D/g, ''))}
                placeholder={String(somaLinhas || '')} keyboardType="number-pad" maxLength={4} />
            </View>
          </View>
        </Grupo>
      )}

      {clienteSelecionado && (pacotesOpcoes.length > 0 || pacotesCatalogo.length > 0 || !!pacoteVendido || !!avisoPacoteExibido || !!erroPacotes) && (
        <PacoteDoHorario
          opcoes={pacotesOpcoes} escolhido={pacoteSelecionado} aoEscolher={onPacoteClienteChange}
          vendidoAgora={pacoteVendido && pacoteVendido.clienteId === clienteSelecionado.id && pacoteClienteId === pacoteVendido.id
            && !pacotesCliente.some((p) => p.id === pacoteVendido.id) ? pacoteVendido.nome : null}
          aoTirar={() => setPacoteClienteId('')}
          aviso={avisoPacoteExibido} erro={erroPacotes} aoTentar={() => setRecargaPacotes((n) => n + 1)}
          catalogo={!pacoteClienteId && podeVenderPacote ? pacotesCatalogo : []} aoVender={onPacoteVenderChange} travado={formTravado}
        />
      )}

      {/* Pagamento: só ao criar, como no web. A taxa de reserva some com o pagamento adiantado. */}
      {!editId && linhasPreenchidas.length > 0 && (clienteSelecionado || taxaReservaAtiva) && (
        <Grupo titulo="Pagamento" apoio={saldoCliente > 0 ? `Saldo disponível: ${formatarMoeda(saldoCliente)}` : undefined}>
          {clienteSelecionado && (
            <Alternar titulo="Cliente pagou adiantado?" valor={pagouAdiantado} disabled={formTravado}
              aoMudar={(v) => { setPagouAdiantado(v); if (!v) { setAdiantadoEditado(false); setMetodoAdiantado(null); } }} />
          )}
          {clienteSelecionado && pagouAdiantado && (() => {
            const pago = parseValorBR(valorAdiantado);
            const erroValor = valorTotal <= 0 ? null : validarPagamentoAdiantado(pago, valorTotal);
            return (
              <>
                <Entrada titulo="Valor pago (R$)" accessibilityLabel="Valor pago adiantado" editable={!formTravado} value={valorAdiantado} placeholder="0,00" keyboardType="decimal-pad"
                  onChangeText={(v) => { setValorAdiantado(v); setAdiantadoEditado(true); }} erro={erroValor ?? undefined}
                  apoio={valorTotal <= 0 ? 'Escolha o serviço: o valor é preenchido com o total do atendimento.'
                    : `Vira saldo da cliente: ${formatarMoeda(saldoCliente + (pago > 0 ? pago : 0))} no total. A comanda usa o saldo automaticamente.`} />
                <Opcoes rotulo="Forma do pagamento adiantado" disabled={formTravado} opcoes={METODOS_TAXA.filter((m) => m.key !== 'cortesia').map((m) => ({ valor: m.key, rotulo: m.label }))}
                  marcada={(k) => metodoAdiantado === k} aoEscolher={(k) => setMetodoAdiantado(metodoAdiantado === k ? null : k as MetodoPagTaxa)} />
                <Alternar titulo="Não expira" valor={validadeAdiantado == null} disabled={formTravado}
                  aoMudar={(v) => {
                    validadeEditadaRef.current = true;
                    if (v) { setValidadeAdiantado(null); return; }
                    const d = diasPadraoSaldo ?? 90;
                    setValidadeAdiantado(d); setValidadeTexto(String(d));
                  }} />
                {validadeAdiantado != null && (
                  <Entrada titulo="Validade do saldo (dias)" accessibilityLabel="Validade do saldo em dias" editable={!formTravado} value={validadeTexto} keyboardType="number-pad"
                    erro={validadeAdiantado === 0 ? MSG_VALIDADE_INVALIDA : undefined}
                    onChangeText={(v) => {
                      validadeEditadaRef.current = true;
                      const t = v.replace(/\D/g, '');
                      setValidadeTexto(t);
                      const n = parseInt(t, 10);
                      setValidadeAdiantado(n >= 1 ? n : 0);
                    }} />
                )}
              </>
            );
          })()}

          {taxaReservaAtiva && !pagouAdiantado && (
            <>
              <Alternar titulo="Cobrar taxa de reserva neste atendimento" valor={cobrarTaxaReserva} aoMudar={setCobrarTaxaReserva} disabled={formTravado} />
              {cobrarTaxaReserva && (
                <Entrada titulo="Taxa de reserva (R$)" editable={!formTravado} value={taxaReserva} placeholder="0,00" keyboardType="decimal-pad"
                  onChangeText={(v) => { setTaxaReserva(v); setTaxaReservaEditada(true); }}
                  erro={taxaOk ? undefined : 'Valor da taxa inválido. Use, por exemplo, 30,00.'} />
              )}
              {cobrarTaxaReserva && parseValorBR(taxaReserva) > 0 && (
                <Alternar titulo="Já foi cobrada?" valor={taxaReservaCobrada} disabled={formTravado}
                  aoMudar={(v) => { setTaxaReservaCobrada(v); if (!v) setTaxaReservaMetodo(null); }} />
              )}
              {cobrarTaxaReserva && parseValorBR(taxaReserva) > 0 && taxaReservaCobrada && (
                <Opcoes rotulo="Forma do pagamento da reserva" disabled={formTravado} opcoes={METODOS_TAXA.map((m) => ({ valor: m.key, rotulo: m.label }))}
                  marcada={(k) => taxaReservaMetodo === k} aoEscolher={(k) => setTaxaReservaMetodo(taxaReservaMetodo === k ? null : k as MetodoPagTaxa)} />
              )}
            </>
          )}
        </Grupo>
      )}

      {linhasPreenchidas.length > 0 && <Grupo titulo={temObsPorServico ? 'Só para este horário (opcional)' : 'Observação (opcional)'}>
        <CampoTexto accessibilityLabel="Observação do horário" editable={!motivoEdicaoTravada} value={obs} onChangeText={setObs} multiline placeholder="Preferência, recado, algo combinado" />
      </Grupo>}

      {/* ── Venda única de pacote (padrão "Cobrar na comanda", cliente travada) ── */}
      {!!empresaId && !!clienteSelecionado && (
        <VenderPacoteSheet
          visible={!!vendendoPacoteId}
          empresaId={empresaId}
          pacotes={pacotesCatalogo}
          pacoteId={vendendoPacoteId}
          cliente={{ id: clienteSelecionado.id, nome: clienteSelecionado.nome }}
          padraoCobranca="comanda"
          onClose={() => setVendendoPacoteId(null)}
          onVendido={onPacoteVendido}
        />
      )}
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(NovoAgendamento);
