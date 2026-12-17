// ============================================================
// TIPOS BASE — App Estética
// ============================================================

export type PerfilRole = 'gestor' | 'profissional';

export type AgendamentoStatus =
  | 'agendado'
  | 'confirmado'
  | 'concluido'
  | 'cancelado'
  | 'faltou';

export type PagamentoMetodo = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'cortesia';
export type PagamentoStatus = 'pendente' | 'pago' | 'estornado';
export type ComissaoStatus  = 'pendente' | 'pago';
export type DespesaStatus   = 'pendente' | 'pago';
export type TaxaCancelamentoStatus = 'pendente' | 'pago' | 'cancelada';
export type TaxaReservaStatus = 'pendente' | 'pago' | 'retida' | 'cancelada';
export type ComandaStatus   = 'aberta' | 'fechada';
export type MovimentoTipo   = 'entrada' | 'saida' | 'ajuste';

// ============================================================

export interface User {
  id: string;
  nome: string;
  telefone?: string;
  email?: string;
  data_nascimento?: string;
  endereco?: string;
  foto_url?: string;
  created_at: string;
  /** Preferências de notificação por usuário (migration 077), true por padrão. */
  notif_resumo_diario?: boolean;
  notif_lembrete_atendimento?: boolean;
}

export interface Empresa {
  id: string;
  owner_id: string;
  nome: string;
  cnpj?: string;
  endereco?: string;
  telefone?: string;
  logo_url?: string;
  segmento?: string | null;
  /** Meta de receita bruta do mês (Dashboard). */
  meta_mensal?: number | null;
  horario_funcionamento?: Record<string, { inicio: string; fim: string }>;
  ativo: boolean;
  created_at: string;
  taxa_cancelamento_ativa: boolean;
  taxa_cancelamento_modo: 'percentual' | 'fixo';
  taxa_cancelamento_valor: number;
  taxa_cancelamento_aplica_cancelado: boolean;
  taxa_cancelamento_aplica_faltou: boolean;
  taxa_reserva_ativa: boolean;
  taxa_reserva_modo: 'percentual' | 'fixo';
  taxa_reserva_valor: number;
  saldo_expira_ativo?: boolean;
  saldo_validade_dias?: number | null;
  /** 109: o que o saldo paga, troco como saldo e repasse da taxa (ausentes sem a 109). */
  saldo_paga_servicos?: boolean;
  saldo_paga_extras?: boolean;
  saldo_paga_produtos?: boolean;
  saldo_paga_pacotes?: boolean;
  saldo_aceita_troco?: boolean;
  taxa_repasse_permitido?: boolean;
  taxa_repasse_padrao?: boolean;
}

export interface EmpresaMembro {
  id: string;
  empresa_id: string;
  user_id: string;
  role: PerfilRole;
  percentual_comissao: number;
  ativo: boolean;
  created_at: string;
  // joins opcionais
  user?: User;
  empresa?: Empresa;
}

export interface Servico {
  id: string;
  empresa_id: string;
  nome: string;
  descricao?: string;
  preco: number;
  custo: number;
  duracao_minutos: number;
  categoria?: string;
  categoria_id?: string | null;
  ativo: boolean;
}

export interface Pacote {
  id: string;
  empresa_id: string;
  nome: string;
  preco: number;
  validade_dias: number;
  ativo: boolean;
  servicos?: Servico[];
}

export interface Agendamento {
  id: string;
  empresa_id: string;
  profissional_id: string;
  cliente_id: string;
  servico_id: string;
  comanda_id?: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  status: AgendamentoStatus;
  valor: number;
  observacao?: string;
  created_at: string;
  // joins opcionais
  profissional?: User;
  cliente?: Pick<Cliente, 'id' | 'nome'> & Partial<Cliente>;
  servico?: Servico;
}

/** Cliente do estabelecimento (`public.clientes`) — não é um usuário do app. */
export interface Cliente {
  id: string;
  empresa_id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  data_nascimento: string | null;
  observacoes: string | null;
  endereco: string | null;
  ativo: boolean;
  created_at: string;
}

export interface Comanda {
  id: string;
  empresa_id: string;
  cliente_id: string;
  profissional_id?: string;
  status: ComandaStatus;
  valor_total: number;
  desconto: number;
  desconto_reserva?: number;
  valor_final: number;
  observacao?: string;
  fechada_at?: string;
  created_at: string;
  agendamentos?: Agendamento[];
}

export interface Pagamento {
  id: string;
  empresa_id: string;
  comanda_id?: string;
  agendamento_id?: string;
  cliente_id?: string;
  valor: number;
  metodo: PagamentoMetodo;
  status: PagamentoStatus;
  created_at: string;
}

export interface Comissao {
  id: string;
  empresa_id: string;
  profissional_id: string;
  agendamento_id: string;
  valor_servico: number;
  percentual: number;
  valor_comissao: number;
  status: ComissaoStatus;
  created_at: string;
  agendamento?: Agendamento;
}

export interface Produto {
  id: string;
  empresa_id: string;
  nome: string;
  categoria?: string;
  unidade: string;
  preco_custo: number;
  preco_venda: number;
  estoque_atual: number;
  estoque_minimo: number;
  ativo: boolean;
}

export interface EstoqueMovimento {
  id: string;
  produto_id: string;
  empresa_id: string;
  tipo: MovimentoTipo;
  quantidade: number;
  motivo?: string;
  agendamento_id?: string;
  created_at: string;
}

export interface Despesa {
  id: string;
  empresa_id: string;
  descricao: string;
  categoria?: string;
  valor: number;
  recorrente: boolean;
  periodicidade?: 'mensal' | 'semanal' | 'trimestral' | 'semestral' | 'anual';
  data_vencimento?: string;
  recorrencia_ate?: string;
  parcela_atual?: number;
  total_parcelas?: number;
  valor_total_compra?: number;
  data_pagamento?: string;
  status: DespesaStatus;
  created_at: string;
}

export interface TaxaCancelamento {
  id: string;
  empresa_id: string;
  agendamento_id: string;
  cliente_id: string;
  valor: number;
  status: TaxaCancelamentoStatus;
  created_at: string;
  paga_em?: string;
  metodo?: PagamentoMetodo | null;
  agendamento?: { data_hora_inicio: string; servico?: { nome: string } | null };
}

export interface TaxaReserva {
  id: string;
  empresa_id: string;
  agendamento_id: string;
  cliente_id: string | null;
  valor: number;
  status: TaxaReservaStatus;
  created_at: string;
  paga_em?: string;
  metodo?: PagamentoMetodo | null;
}

export interface AnamneseFicha {
  id: string;
  empresa_id: string;
  cliente_id: string;
  profissional_id?: string;
  /** Formato canônico em shared/anamnese.ts — sempre passar por normalizarAnamnese. */
  respostas: unknown;
  created_at: string;
  updated_at: string;
}

export interface Notificacao {
  id: string;
  user_id: string;
  empresa_id?: string;
  tipo: 'agendamento' | 'comissao' | 'pagamento' | 'estoque_baixo' | 'cliente_sumido';
  titulo: string;
  mensagem?: string;
  lida: boolean;
  created_at: string;
}

// ============================================================
// AUTH STORE TYPES
// ============================================================

export interface AuthState {
  user: User | null;
  // empresa ativa selecionada (profissional pode ter mais de uma)
  empresaAtiva: Empresa | null;
  // papel do usuário na empresa ativa
  roleAtivo: PerfilRole | null;
  // é owner da empresa ativa?
  isOwner: boolean;
}
