/**
 * Pedido do Assistente: o que a IA devolve e o app executa.
 * A IA só escolhe entre estas opções. Quem calcula e escreve a resposta é o app.
 */
import { diaDaSemana, somarDias, ultimoDiaDoMes } from '../periodos';

export const TIPOS_PEDIDO = [
  'resumo', 'comparar', 'explicar_lucro', 'simular_comissao', 'margem_servicos', 'clientes_ausentes', 'ajuda', 'fora',
] as const;
export const PERIODOS_PEDIDO = [
  'hoje', 'semana', 'mes', 'mes_anterior', 'trimestre', 'semestre', 'ano', 'custom',
] as const;
export const MESES = [
  'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;
/** O que a IA pode escolher. Ela só diz o nome; as datas de ontem, semana passada e meses são calculadas aqui. */
export const PERIODOS_IA = [...PERIODOS_PEDIDO, 'ontem', 'semana_passada', ...MESES] as const;
export const AGRUPAMENTOS = ['profissional', 'servico', 'cliente', 'dia_semana', 'pagamento'] as const;
/** Uma forma de pagamento só. 'cartao' = crédito e débito. */
export const METODOS = ['pix', 'dinheiro', 'cartao', 'credito', 'debito', 'cortesia'] as const;
export const INDICADORES = [
  'geral', 'faturamento', 'lucro', 'despesas', 'taxas', 'comissoes', 'ticket_medio', 'atendimentos', 'faltas',
] as const;
export const TEMAS_AJUDA = [
  'reabrir_comanda', 'fechar_comanda', 'agendar', 'bloquear_horario', 'cadastrar_cliente', 'saldo_cliente',
  'vender_pacote', 'comprar_estoque', 'pagar_comissao', 'convidar_equipe', 'outro',
] as const;

export type TipoPedido = (typeof TIPOS_PEDIDO)[number];
export type Agrupamento = (typeof AGRUPAMENTOS)[number];
export type MetodoPedido = (typeof METODOS)[number];
export type Indicador = (typeof INDICADORES)[number];
export type TemaAjuda = (typeof TEMAS_AJUDA)[number];
export type PeriodoPedido =
  | { chave: Exclude<(typeof PERIODOS_PEDIDO)[number], 'custom'> }
  | { chave: 'custom'; ini: string; fim: string };

export type Pedido =
  /** Com `pessoa`, só os números dela. */
  | { tipo: 'resumo'; indicador: Indicador; periodo: PeriodoPedido; pessoa?: string }
  /** `servico` e `metodo` limitam a conta a um serviço (ou parte do nome) ou a uma forma de pagamento. */
  | { tipo: 'comparar'; agrupar: Agrupamento; periodo: PeriodoPedido; pessoa?: string; servico?: string; metodo?: MetodoPedido }
  | { tipo: 'explicar_lucro'; periodo: PeriodoPedido }
  | { tipo: 'simular_comissao'; pessoa: string; percentual: number; periodo: PeriodoPedido }
  | { tipo: 'margem_servicos'; servico?: string }
  | { tipo: 'clientes_ausentes' }
  | { tipo: 'ajuda'; tema: TemaAjuda }
  | { tipo: 'fora' };

const INICIO_MINIMO = '2000-01-01';

function um<T extends string>(lista: readonly T[], v: unknown): T | null {
  return typeof v === 'string' && (lista as readonly string[]).includes(v) ? (v as T) : null;
}

/** Data real 'yyyy-MM-dd' (recusa 2026-02-30). */
export function diaValido(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < INICIO_MINIMO) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

function nome(v: unknown): string | null {
  const t = typeof v === 'string' ? v.trim() : '';
  return t && t.length <= 60 ? t : null;
}

/** Mês pelo nome. Sem ano, é o mais recente que já começou. */
export function lerMes(mes: number, ano: unknown, hoje: string): PeriodoPedido | null {
  const [anoHoje, mesHoje] = hoje.split('-').map(Number);
  if (ano !== undefined && ano !== null && (typeof ano !== 'number' || !Number.isInteger(ano) || ano < 2000 || ano > anoHoje)) return null;
  const a = typeof ano === 'number' ? ano : mes > mesHoje ? anoHoje - 1 : anoHoje;
  const chave = `${a}-${String(mes).padStart(2, '0')}`;
  if (chave > hoje.slice(0, 7)) return null;
  return chave === hoje.slice(0, 7) ? { chave: 'mes' } : { chave: 'custom', ini: `${chave}-01`, fim: ultimoDiaDoMes(chave) };
}

/** Sem período = mês atual. O fim nunca passa de `hoje`. Inválido = null. */
function lerPeriodo(b: Record<string, unknown>, hoje: string): PeriodoPedido | null {
  if (b.periodo === undefined || b.periodo === null || b.periodo === '') return { chave: 'mes' };
  const mes = um(MESES, b.periodo);
  if (mes) return lerMes(MESES.indexOf(mes) + 1, b.ano, hoje);
  if (b.periodo === 'ontem') return { chave: 'custom', ini: ontem(hoje), fim: ontem(hoje) };
  if (b.periodo === 'semana_passada') {
    const sabado = somarDias(hoje, -diaDaSemana(hoje) - 1);
    return { chave: 'custom', ini: somarDias(sabado, -6), fim: sabado };
  }
  const chave = um(PERIODOS_PEDIDO, b.periodo);
  if (!chave) return null;
  if (chave !== 'custom') return { chave };
  const ini = diaValido(b.inicio);
  const fim = diaValido(b.fim);
  if (!ini || !fim || ini > fim || ini > hoje) return null;
  return { chave, ini, fim: fim > hoje ? hoje : fim };
}

/**
 * Confere o que veio da IA. Qualquer campo inválido devolve `null` ("não entendi"):
 * nunca completa um dado errado por conta própria. Um nome que não cabe no tipo escolhido nunca é
 * descartado: a resposta sairia com os números do estúdio inteiro como se fossem da pessoa.
 */
export function validarPedido(bruto: unknown, hoje: string): Pedido | null {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const b = bruto as Record<string, unknown>;
  const tipo = um(TIPOS_PEDIDO, b.tipo);
  const vazio = (x: unknown) => x === undefined || x === null || x === '';
  const servico = vazio(b.servico) ? undefined : nome(b.servico);
  const metodo = vazio(b.metodo) ? undefined : um(METODOS, b.metodo);
  if (servico === null || metodo === null) return null;
  switch (tipo) {
    case null: return null;
    case 'margem_servicos': return { tipo, ...(servico ? { servico } : {}) };
    case 'clientes_ausentes':
    case 'fora':
      return { tipo };
    case 'ajuda': return { tipo, tema: um(TEMAS_AJUDA, b.tema) ?? 'outro' };
  }
  const periodo = lerPeriodo(b, hoje);
  if (!periodo) return null;
  const pessoa = vazio(b.pessoa) ? undefined : nome(b.pessoa);
  if (pessoa === null) return null;
  const comNome = pessoa ? { pessoa } : {};
  // Filtro que não cabe no tipo: melhor "não entendi" do que a conta sem ele.
  if (servico && metodo) return null;
  if ((servico || metodo) && (tipo === 'explicar_lucro' || tipo === 'simular_comissao')) return null;
  switch (tipo) {
    // Lucro é do estúdio inteiro: com nome, vale o resumo da pessoa.
    case 'explicar_lucro': return pessoa ? { tipo: 'resumo', indicador: 'lucro', periodo, pessoa } : { tipo, periodo };
    case 'resumo': {
      const indicador = b.indicador ? um(INDICADORES, b.indicador) : 'geral';
      if (indicador && servico) return { tipo: 'comparar', agrupar: 'servico', periodo, ...comNome, servico };
      if (indicador && metodo) return { tipo: 'comparar', agrupar: 'pagamento', periodo, ...comNome, metodo };
      return indicador ? { tipo, indicador, periodo, ...comNome } : null;
    }
    case 'comparar': {
      const agrupar = um(AGRUPAMENTOS, b.agrupar);
      if (!agrupar || (servico && agrupar === 'pagamento') || (metodo && agrupar !== 'pagamento')) return null;
      // Ranking de uma pessoa só é o resumo dela.
      if (pessoa && agrupar === 'profissional' && !servico) return { tipo: 'resumo', indicador: 'faturamento', periodo, pessoa };
      return { tipo, agrupar, periodo, ...comNome, ...(servico ? { servico } : {}), ...(metodo ? { metodo } : {}) };
    }
    case 'simular_comissao': {
      const percentual = b.percentual;
      if (!pessoa || typeof percentual !== 'number' || !(percentual >= 0 && percentual <= 100)) return null;
      return { tipo, pessoa, percentual, periodo };
    }
  }
}

/** Pedido → campos simples, no formato que a IA lê e escreve (usado na continuação da conversa). */
export function pedidoEmCampos(p: Pedido): Record<string, string | number> {
  const campos: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(p)) {
    if (k !== 'periodo' && (typeof v === 'string' || typeof v === 'number')) campos[k] = v;
  }
  if ('periodo' in p) {
    campos.periodo = p.periodo.chave;
    if (p.periodo.chave === 'custom') { campos.inicio = p.periodo.ini; campos.fim = p.periodo.fim; }
  }
  return campos;
}

/** Ontem em 'yyyy-MM-dd'. */
export const ontem = (hoje: string): string => somarDias(hoje, -1);
