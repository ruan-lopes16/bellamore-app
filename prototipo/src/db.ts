/**
 * Adaptador exclusivo do HTML de demonstração. As telas recebem objetos novos a cada consulta.
 * Todos os efeitos ficam no cenário desta aba e desaparecem quando o arquivo é recarregado.
 * Reproduz os contratos usados pelas telas, sem emular a segurança ou a contabilidade do banco.
 */
import { seed } from './seed'
import { CHAVES_PERMISSAO, resolverPermissao, type PermissoesUsuario } from '../../shared/permissoes'
import { dataValidade, ratearValorPago } from '../../shared/pacotes'
import { hojeBRT } from '../../shared/periodos'
import { perguntaTaxaCancelamento } from '../../shared/taxas-atendimento'
import { ratearDescontoCentavos } from '../../shared/comanda-fechamento'
import { acrescimoRepasse, valorLiquido } from '../../shared/taxas-cartao'
import { calcularExpiraEm } from '../../shared/saldo-cliente'

type Role = 'owner' | 'gestor' | 'profissional'
type Row = Record<string, any>
type Test = (row: Row) => boolean
const identities = { owner: 'ana', profissional: 'bia', gestor: 'leo' }
let role: Role = 'owner'
export function setRole(next: Role) { role = next }
export function getUserId() { return identities[role] }
export const db = seed()
const rows = (table: string): Row[] => db[table] ??= []
const byId = (table: string, id: string) => rows(table).find(r => r.id === id)
const studio = () => byId('empresas', 'studio')!
const member = (id = getUserId()) => rows('empresa_membros').find(r => r.user_id === id)
const now = () => new Date().toISOString()
const money = (v: number) => Math.round(v * 100) / 100
const sum = (items: Row[], value: (r: Row) => number) => money(items.reduce((n, r) => n + Number(value(r)), 0))
let sequence = 0
const freshId = () => 'demo-' + (++sequence)

/** Mesma precedência do catálogo compartilhado, inclusive quando se testa uma exceção no painel. */
export function getPermissions(): PermissoesUsuario {
  const overrides = (table: string, key: string, id: string) => Object.fromEntries(
    rows(table).filter(r => r[key] === id).map(r => [r.chave, r.permitido])
  )
  const isOwner = role === 'owner'
  const papel = role === 'owner' ? null : role
  const papelLinhas = overrides('permissoes_papel', 'papel', role)
  const membroLinhas = overrides('permissoes_membro', 'user_id', getUserId())
  const chaves = CHAVES_PERMISSAO.filter(k => resolverPermissao({ isOwner, papel, papelLinhas, membroLinhas }, k))
  return { isOwner, papel, chaves }
}

/** Aplica à busca geral os mesmos filtros das consultas feitas por cada tela. */
export function visibleRows(table: string): Row[] {
  if (table === 'v_produtos_estoque_baixo') return rows('produtos').filter(r => +r.estoque_atual <= +r.estoque_minimo)
  const data = rows(table)
  if (role === 'owner') return data
  const id = getUserId()
  const { chaves } = getPermissions()
  if (table === 'comissoes' && !chaves.includes('comissoes.ver_todas')) return data.filter(r => r.profissional_id === id)
  if (!chaves.includes('agenda.ver_equipe')) {
    if (table === 'agendamentos') return data.filter(r => r.profissional_id === id)
    if (table === 'agenda_bloqueios') return data.filter(r => !r.profissional_id || r.profissional_id === id)
    if (table === 'comandas') {
      const own = new Set(rows('agendamentos').filter(r => r.profissional_id === id).map(r => r.comanda_id))
      return data.filter(r => r.profissional_id === id || own.has(r.id))
    }
    if (table === 'comanda_itens') {
      const own = new Set(visibleRows('comandas').map(r => r.id))
      return data.filter(r => own.has(r.comanda_id))
    }
  }
  if (table === 'clientes' && !chaves.includes('clientes.ver_todas')) {
    const own = new Set(rows('agendamentos').filter(r => r.profissional_id === id).map(r => r.cliente_id))
    return data.filter(r => own.has(r.id) || r.created_by === id)
  }
  return data
}

/** Separa os campos sem dividir listas aninhadas de relações ou filtros and(...). */
function fields(text: string) {
  const parts: string[] = []
  let depth = 0, start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    if (text[i] === ')') depth--
    if (text[i] === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(text.slice(start).trim())
  return parts.filter(Boolean)
}

const childKeys: Record<string, string> = {
  agendamento_servicos: 'agendamento_id', pacote_servicos: 'pacote_id',
  pacote_uso: 'pacote_cliente_id', venda_itens: 'venda_id', pagamentos: 'venda_id',
}

/** Compila o select uma vez por consulta, incluindo chaves com alias e !inner. */
function projection(table: string, select: string): (r: Row) => Row | null {
  const columns = fields(select)
  const scalar = columns.filter(c => !c.includes('('))
  const joins = columns.filter(c => c.includes('(')).map(c => {
    const start = c.indexOf('(')
    const [ref, fk] = c.slice(0, start).split('!')
    const [alias, related = alias] = ref.split(':')
    const childKey = related === 'agendamentos' && table === 'comandas' ? 'comanda_id' : childKeys[related]
    const key = alias === 'autor' ? (table === 'comanda_alteracoes' ? 'feita_por' : 'criado_por')
      : alias === 'users' ? 'user_id'
      : alias === 'cliente' && table === 'comandas' ? 'clientes_id'
      : alias === 'item' ? 'comanda_item_id' : alias + '_id'
    const project = projection(related, c.slice(start + 1, -1))
    const index = new Map<string, Row[]>()
    for (const item of visibleRows(related)) {
      const id = item[childKey ?? 'id']
      if (!index.has(id)) index.set(id, [])
      index.get(id)!.push(item)
    }
    return { alias, key, childKey, index, project, inner: fk === 'inner' }
  })
  return r => {
    const out = scalar.includes('*') ? { ...r } : Object.fromEntries(scalar.map(k => [k, r[k] ?? null]))
    for (const j of joins) {
      const id = j.childKey ? r.id : r[j.key]
      const found = (j.index.get(id) ?? []).map(j.project).filter(Boolean)
      if (j.inner && !found.length) return null
      out[j.alias] = j.childKey ? found : found[0] ?? null
    }
    return out
  }
}

function compare(a: any, b: any): number {
  if (a === b) return 0
  if (typeof a === 'string' && typeof b === 'string') {
    if (/^\d{4}-\d\d-\d\dT/.test(a) && /^\d{4}-\d\d-\d\dT/.test(b)) return Date.parse(a) - Date.parse(b)
    return a.localeCompare(b, 'pt-BR')
  }
  return a < b ? -1 : 1
}

function test(key: string, op: string, value: any): Test {
  const path = key.split('.')
  return row => {
    const x = path.reduce<any>((r, k) => r?.[k], row) ?? null
    if (op === 'is') return x === value
    if (x === null) return false
    switch (op) {
      case 'eq': return x === value
      case 'neq': return x !== value
      case 'in': return value.includes(x)
      case 'gte': return compare(x, value) >= 0
      case 'gt': return compare(x, value) > 0
      case 'lte': return compare(x, value) <= 0
      case 'lt': return compare(x, value) < 0
      default: return false
    }
  }
}

function fail(message: string, code = 'P0001'): never { throw Object.assign(new Error(message), { code }) }

/** Em erro ou prévia da comanda, descarta inclusive os efeitos secundários da mesma operação. */
function execute(write: boolean, run: () => any) {
  const before = write ? structuredClone(db) : null
  try {
    return { error: null, ...structuredClone(run()) }
  } catch (e: any) {
    if (before) {
      for (const key of Object.keys(db)) if (!(key in before)) delete db[key]
      Object.assign(db, before)
    }
    return { data: null, count: null, error: { message: e.message, code: e.code ?? 'DEMO' } }
  }
}

/** Construtor aguardável como supabase-js. Só executa a consulta ao consumir a promessa. */
class Query {
  private columns = '*'
  private options: Row = {}
  private filters: Test[] = []
  private joinedFilters: Test[] = []
  private orders: Row[] = []
  private start = 0
  private end = Infinity
  private one = ''
  private operation = 'read'
  private changes: Row[] = []
  private conflict: Row = {}
  private returning = false
  constructor(private table: string) {}
  select(columns = '*', options = {}) { this.columns = columns; this.options = options; this.returning = true; return this }
  single() { this.one = 'single'; return this }
  maybeSingle() { this.one = 'maybe'; return this }
  order(key: string, options = {}) { this.orders.push({ key, ...options }); return this }
  range(start: number, end: number) { this.start = start; this.end = end + 1; return this }
  limit(n: number) { this.end = this.start + n; return this }
  private where(key: string, op: string, value: any, invert = false) {
    const matches = test(key, op, value)
    const filters = key.includes('.') ? this.joinedFilters : this.filters
    filters.push(invert ? r => !matches(r) : matches)
    return this
  }
  eq(k: string, v: any) { return this.where(k, 'eq', v) }
  neq(k: string, v: any) { return this.where(k, 'neq', v) }
  is(k: string, v: any) { return this.where(k, 'is', v) }
  in(k: string, v: any[]) { return this.where(k, 'in', v) }
  gt(k: string, v: any) { return this.where(k, 'gt', v) }
  gte(k: string, v: any) { return this.where(k, 'gte', v) }
  lt(k: string, v: any) { return this.where(k, 'lt', v) }
  lte(k: string, v: any) { return this.where(k, 'lte', v) }
  not(k: string, op: string, v: any) {
    return this.where(k, op, op === 'in' ? v.replace(/[()"]/g, '').split(',') : v, true)
  }
  or(text: string) {
    const groups = fields(text).map(group => fields(group.replace(/^and\((.*)\)$/, '$1')).map(clause => {
      const [key, op, ...value] = clause.split('.')
      return test(key, op, value.join('.'))
    }))
    this.filters.push(r => groups.some(group => group.every(check => check(r))))
    return this
  }
  insert(values: Row | Row[]) { this.operation = 'insert'; this.changes = [values].flat(); return this }
  upsert(values: Row | Row[], options = {}) { this.insert(values); this.operation = 'upsert'; this.conflict = options; return this }
  update(values: Row) { this.operation = 'update'; this.changes = [values]; return this }
  delete() { this.operation = 'delete'; return this }
  private run() {
    const table = this.table
    let result = visibleRows(table).filter(r => this.filters.every(check => check(r)))
    if (this.operation === 'delete') {
      for (const r of result) remove(table, r)
    } else if (this.operation === 'update') {
      for (const r of result) update(table, r, this.changes[0])
    } else if (this.operation !== 'read') {
      const keys: string[] = (this.conflict.onConflict ?? (table === 'estoque_unidades_empresa' ? 'empresa_id' : 'id')).split(',')
      result = this.changes.flatMap(v => {
        const old = this.operation === 'upsert' && rows(table).find(r => keys.every(k => v[k] != null && v[k] === r[k]))
        if (!old) return [insert(table, v)]
        if (this.conflict.ignoreDuplicates) return []
        update(table, old, v)
        return [old]
      })
    }
    if (!this.returning && this.operation !== 'read') return { data: null }
    if (this.orders.length) result.sort((a, b) => {
      for (const { key, ascending = true, nullsFirst = !ascending } of this.orders) {
        if (a[key] == null && b[key] == null) continue
        if (a[key] == null || b[key] == null) return (a[key] == null) === nullsFirst ? -1 : 1
        const delta = compare(a[key], b[key])
        if (delta) return ascending ? delta : -delta
      }
      return 0
    })
    const data = result.map(projection(table, this.columns)).filter(r => r && this.joinedFilters.every(check => check(r)))
    const page = data.slice(this.start, this.end)
    if (this.one && (page.length > 1 || (!page.length && this.one === 'single'))) fail('Registro não encontrado ou ambíguo.', 'PGRST116')
    return { data: this.options.head ? null : this.one ? page[0] ?? null : page, count: this.options.count ? data.length : null }
  }
  then(resolve: (value: any) => any, reject?: (err: any) => any) {
    return Promise.resolve(execute(this.operation !== 'read', () => this.run())).then(resolve, reject)
  }
}

function discard(table: string, matches: Test) {
  db[table] = rows(table).filter(r => !matches(r))
}

function remove(table: string, row: Row) {
  const linked = (tables: string[], key: string) => tables.some(t => rows(t).some(r => r[key] === row.id))
  if (table === 'clientes' && (linked(['agendamentos', 'vendas', 'pacote_clientes', 'saldo_movimentos', 'anamnese_fichas'], 'cliente_id')
    || linked(['comandas'], 'clientes_id'))) fail('Cliente com histórico. Arquive a ficha para mantê-lo.')
  if (table === 'agendamentos') {
    if (row.status === 'concluido') fail('Um atendimento concluído não pode ser excluído.')
    for (const child of ['agendamento_servicos', 'taxas_reserva', 'taxas_cancelamento', 'avaliacoes']) {
      discard(child, r => r.agendamento_id === row.id)
    }
  }
  if (table === 'servicos') {
    if (linked(['agendamentos', 'agendamento_servicos', 'comanda_itens', 'pacote_servicos', 'pacote_uso'], 'servico_id')) {
      fail('Este serviço já foi usado. Desative em vez de excluir.')
    }
    discard('servico_produtos', r => r.servico_id === row.id)
  }
  if (table === 'produtos' && linked(['servico_produtos', 'venda_itens', 'estoque_movimentos'], 'produto_id')) {
    fail('Este produto possui histórico e não pode ser excluído.')
  }
  if (table === 'pacotes') {
    if (linked(['pacote_clientes'], 'pacote_id')) fail('Este pacote já foi vendido.')
    discard('pacote_servicos', r => r.pacote_id === row.id)
  }
  if (table === 'pacote_uso' && row.agendamento_id) {
    const ag = byId('agendamentos', row.agendamento_id)
    if (ag) ag.pacote_cliente_id = null
  }
  if (table === 'categorias_servico') {
    for (const r of rows('servicos')) if (r.categoria_id === row.id) r.categoria_id = null
  }
  discard(table, r => r === row)
}

/** Valores automáticos e efeitos que precisam reaparecer em outras telas da mesma visita. */
function insert(table: string, values: Row): Row {
  const r: Row = { empresa_id: 'studio', created_at: now(), created_by: getUserId(), ...structuredClone(values) }
  r.id ??= freshId()
  if (byId(table, r.id)) fail('Registro duplicado.', '23505')
  if (['clientes', 'servicos', 'produtos', 'pacotes'].includes(table)) r.ativo ??= true
  if (['cartao_maquininhas', 'cartao_bandeiras'].includes(table)) r.ativa ??= true
  if (table === 'agendamentos') {
    r.comanda_id ??= null
    r.pacote_cliente_id ??= null
    r.desconto_rateado ??= 0
    r.status ??= 'agendado'
  }
  if (table === 'avaliacoes') r.profissional_id = member(byId('agendamentos', r.agendamento_id)?.profissional_id)?.id
  if (table === 'vendas') r.valor_final = money(r.valor_total - (r.desconto || 0))
  if (table === 'estoque_movimentos') {
    const product = byId('produtos', r.produto_id)
    if (!product || !(r.quantidade > 0)) fail('Confira o produto e a quantidade.')
    const balance = +product.estoque_atual + (r.tipo === 'saida' ? -1 : 1) * r.quantidade
    if (balance < -0.0001) fail('Estoque insuficiente para ' + product.nome + '.')
    product.estoque_atual = Math.round(balance * 1000) / 1000
  }
  if (table === 'saldo_movimentos' && r.tipo !== 'credito') {
    const credit = credits(r.cliente_id).find(c => c.credito_id === r.credito_id)
    if (!credit || r.valor <= 0 || r.valor > credit.restante) fail('O valor ultrapassa o saldo disponível.')
  }
  if (table === 'pacote_uso') {
    const pc = byId('pacote_clientes', r.pacote_cliente_id)
    const limit = sum(rows('pacote_servicos').filter(s => s.pacote_id === pc?.pacote_id), s => s.quantidade)
    if (limit && rows(table).filter(s => s.pacote_cliente_id === r.pacote_cliente_id).length >= limit) {
      fail('Este pacote já usou todas as sessões.')
    }
  }
  rows(table).push(r)
  return r
}

/** Mantém uma comissão pendente por serviço e preserva as já pagas. */
function commission(row: Row, extra = false) {
  const key = extra ? 'comanda_item_id' : 'agendamento_id'
  const old = rows('comissoes').find(c => c[key] === row.id)
  if (old?.status === 'pago') return
  if (old) discard('comissoes', c => c === old)
  const percentual = member(row.profissional_id)?.percentual_comissao ?? 0
  const value = money((extra ? row.quantidade * row.valor_unit : row.valor) - (row.desconto_rateado ?? 0))
  if (!row.profissional_id || !percentual || value <= 0 || row.pacote_cliente_id) return
  insert('comissoes', {
    id: old?.id, created_at: old?.created_at ?? row.data_hora_inicio ?? now(),
    [key]: row.id, percentual, valor_servico: value, profissional_id: row.profissional_id,
    valor_comissao: money(value * percentual / 100), status: 'pendente',
  })
}

function update(table: string, row: Row, values: Row) {
  const previous = { ...row }
  Object.assign(row, structuredClone(values), { updated_at: now() })
  if (table !== 'agendamentos') return
  if (previous.status !== row.status && row.cobrar_taxa_cancelamento !== false) {
    const e = studio()
    const fee = perguntaTaxaCancelamento({
      ativa: e.taxa_cancelamento_ativa, modo: e.taxa_cancelamento_modo, valor: e.taxa_cancelamento_valor,
      aplicaCancelado: e.taxa_cancelamento_aplica_cancelado !== false, aplicaFaltou: e.taxa_cancelamento_aplica_faltou !== false,
    }, row.status, row.cliente_id, row.valor)
    if (fee.perguntar && !rows('taxas_cancelamento').some(f => f.agendamento_id === row.id)) {
      insert('taxas_cancelamento', { cliente_id: row.cliente_id, agendamento_id: row.id, valor: fee.valor, status: 'pendente', motivo: row.status })
    }
  }
  if (row.status === 'concluido') {
    commission(row)
    if (previous.status !== 'concluido' || values.comanda_id) {
      const existing = rows('pacote_uso').find(s => s.agendamento_id === row.id)
      if (existing && existing.pacote_cliente_id !== row.pacote_cliente_id) discard('pacote_uso', s => s === existing)
      const pc = byId('pacote_clientes', row.pacote_cliente_id)
      if (pc && existing?.pacote_cliente_id !== pc.id && byId('pacotes', pc.pacote_id)?.controla_sessoes !== false) {
        insert('pacote_uso', { pacote_cliente_id: pc.id, agendamento_id: row.id, servico_id: row.servico_id, created_at: row.data_hora_inicio })
      }
    }
  }
}

/** Créditos em ordem de vencimento. Cada uso ou ajuste aponta para um único crédito. */
function credits(client?: string) {
  const moves = rows('saldo_movimentos')
  return moves.filter(r => r.tipo === 'credito' && (client === undefined || r.cliente_id === client))
    .map(r => ({
      credito_id: r.id, pago_em: r.pago_em, expira_em: r.expira_em ?? null, valor: r.valor,
      vencido: !!r.expira_em && Date.parse(r.expira_em) <= Date.now(),
      restante: money(r.valor - sum(moves.filter(m => m.credito_id === r.id), m => m.valor)),
    }))
    .sort((a, b) => compare(a.expira_em ?? '9999', b.expira_em ?? '9999') || compare(a.pago_em, b.pago_em))
}

function payments(parent: Row, splits: Row[], client: string) {
  for (const p of splits.length ? splits : [{ metodo: 'cortesia', valor: 0 }]) {
    const extra = p.repassar_taxa ? acrescimoRepasse(p.valor, p.taxa_perc) : p.acrescimo_taxa ?? 0
    const payment = insert('pagamentos', {
      parcelas: 1, status: 'pago', ...p, ...parent, id: p.pagamento_id, acrescimo_taxa: extra,
      valor_liquido: p.taxa_perc == null ? null : valorLiquido(p.valor + extra, p.taxa_perc),
    })
    if (p.metodo !== 'saldo') continue
    let remaining = p.valor
    for (const c of credits(client)) {
      if (c.vencido || c.restante <= 0 || remaining <= 0) continue
      const valor = Math.min(remaining, c.restante)
      insert('saldo_movimentos', { tipo: 'uso', cliente_id: client, credito_id: c.credito_id, pagamento_id: payment.id, valor })
      remaining = money(remaining - valor)
    }
    if (remaining > 0) fail('Saldo insuficiente.')
  }
}

function sellProducts(items: Row[], client: string, discount: number, id = freshId(), comanda_id?: string) {
  if (byId('vendas', id)) return id
  const valor_total = sum(items, r => r.quantidade * r.preco_unitario)
  insert('vendas', { id, cliente_id: client, valor_total, desconto: discount, comanda_id })
  for (const item of items) {
    const { produto_id, quantidade, preco_unitario } = item
    insert('venda_itens', { produto_id, quantidade, preco_unitario, venda_id: id })
    insert('estoque_movimentos', { produto_id, quantidade, tipo: 'saida', comanda_id, motivo: comanda_id ? 'Produto via comanda' : 'Venda avulsa' })
  }
  return id
}

function sellPackage(p: Row) {
  if (byId('pacote_clientes', p.venda_id)) return p.venda_id
  const { cliente_id, pacote_id, comanda_id, quantidade, desconto, valor_unit } = p
  const paid = p.cobranca === 'agora'
  const venda_id = paid ? p.venda_id : null
  if (paid) {
    insert('vendas', { id: venda_id, cliente_id, desconto, valor_total: money(valor_unit * quantidade), observacao: 'Pacote', comanda_id })
    if (!comanda_id) payments({ venda_id }, p.pagamentos, cliente_id)
  }
  const values = ratearValorPago(valor_unit, quantidade, desconto)
  if (p.pacote_cliente_id) {
    const pending = byId('pacote_clientes', p.pacote_cliente_id)
    if (pending?.cobranca !== 'pendente') fail('Este pacote já foi cobrado.')
    Object.assign(pending, { comanda_id, venda_id, cobranca: 'paga', valor_pago: values[0] })
  } else {
    const data_inicio = hojeBRT()
    const data_validade = dataValidade(byId('pacotes', pacote_id)?.validade_dias ?? null, data_inicio)
    values.forEach((valor_pago, i) => insert('pacote_clientes', {
      id: i ? freshId() : p.venda_id, cliente_id, pacote_id, venda_id, comanda_id,
      data_inicio, data_validade, valor_pago, status: 'ativo', cobranca: paid ? 'paga' : 'pendente',
    }))
  }
  return p.venda_id
}

function removePackages(id: string, entireSale: boolean) {
  const group = rows('pacote_clientes').filter(r => entireSale ? r.venda_id === id : r.id === id)
  for (const pc of group) {
    if (pc.comanda_id) fail('Pacote vendido em comanda. Confira a comanda da cliente.')
    if (rows('pacote_uso').some(r => r.pacote_cliente_id === pc.id)) fail('Este pacote já tem sessões usadas.')
    for (const a of rows('agendamentos')) if (a.pacote_cliente_id === pc.id) a.pacote_cliente_id = null
    remove('pacote_clientes', pc)
    if (pc.venda_id && !rows('pacote_clientes').some(r => r.venda_id === pc.venda_id)) {
      discard('vendas', r => r.id === pc.venda_id)
      discard('pagamentos', r => r.venda_id === pc.venda_id)
    }
  }
}

/** Simulação local do fechamento, inclusive prévia das mudanças de data e de preço. */
function saveTicket(p: Row, edit: boolean) {
  const id = p.comanda_id
  const old = byId('comandas', id)
  if (old && !edit) return id
  if (edit && !old) fail('Comanda não encontrada.')
  const client = old?.clientes_id ?? p.cliente_id
  const changes: Row[] = []
  const appointments: Row[] = p.atendimentos.map((a: Row) => {
    const row = byId('agendamentos', a.agendamento_id)
    if (!row || ['cancelado', 'faltou'].includes(row.status)) fail('Atendimento indisponível.')
    if (row.comanda_id && row.comanda_id !== id) fail('Este atendimento já teve a comanda fechada.')
    const linked = 'pacote_cliente_id' in a ? a.pacote_cliente_id : row.pacote_cliente_id
    const valor = a.linhas ? sum(a.linhas, l => l.valor) : a.valor ?? row.valor
    return { row, input: a, valor, linked, charge: linked ? 0 : valor }
  })
  const extras: Row[] = p.itens.map((i: Row) => ({ ...i, charge: money(i.quantidade * i.valor_unit) }))
  const lines = [...appointments, ...extras]
  const subtotal = sum(lines, l => l.charge)
  const parts = ratearDescontoCentavos(lines.map(l => Math.round(l.charge * 100)), Math.round(p.desconto * 100))
  lines.forEach((l, i) => { l.desconto_rateado = parts[i] / 100 })
  const fees = rows('taxas_reserva').filter(t => t.paga_em && t.status !== 'cancelada' && appointments.some(a => a.row.id === t.agendamento_id))
  const reserve = Math.min(sum(fees, f => f.valor), money(subtotal - p.desconto))
  const total = money(subtotal - p.desconto - reserve)
  const paid = sum(p.pagamentos, x => x.valor)
  if (paid < total) fail('O pagamento não cobre o total da comanda.')
  const totalBefore = old ? money(old.valor_total - old.desconto) : 0
  const header = { valor_total: subtotal, valor_final: total, desconto: money(p.desconto + reserve), desconto_reserva: reserve }
  const commissionTotals = () => new Map(rows('empresa_membros').map(m => [m.user_id,
    sum(rows('comissoes').filter(c => c.profissional_id === m.user_id), c => c.valor_comissao)]))
  const before = commissionTotals()
  if (old) {
    Object.assign(old, header)
    const paidIds = new Set(rows('pagamentos').filter(r => r.comanda_id === id).map(r => r.id))
    discard('saldo_movimentos', m => paidIds.has(m.pagamento_id))
    discard('pagamentos', r => r.comanda_id === id)
    for (const r of rows('comanda_itens').filter(r => r.comanda_id === id)) {
      if (extras.some(i => i.item_id === r.id)) continue
      if (r.tipo !== 'servico') fail('Este item já movimentou o estoque ou a venda de pacotes.')
      discard('comissoes', c => c.comanda_item_id === r.id && c.status !== 'pago')
      discard('comanda_itens', i => i === r)
    }
  } else {
    insert('comandas', { ...header, id, clientes_id: client, profissional_id: getUserId(), status: 'fechada', fechada_at: now() })
  }
  for (const { row, input, valor, linked, desconto_rateado } of appointments) {
    const base = { alvo: 'atendimento', id: row.id, descricao: byId('servicos', row.servico_id)?.nome ?? 'Atendimento' }
    if (valor !== row.valor) changes.push({ ...base, tipo: 'valor', antes: row.valor, depois: valor })
    if (input.data_hora_inicio && compare(row.data_hora_inicio, input.data_hora_inicio)) {
      const duration = Date.parse(row.data_hora_fim) - Date.parse(row.data_hora_inicio)
      changes.push({ ...base, tipo: 'data', antes: row.data_hora_inicio, depois: input.data_hora_inicio })
      row.data_hora_inicio = input.data_hora_inicio
      row.data_hora_fim = new Date(Date.parse(row.data_hora_inicio) + duration).toISOString()
    }
    if (input.linhas) {
      const shares = ratearDescontoCentavos(input.linhas.map((l: Row) => Math.round(l.valor * 100)), Math.round(desconto_rateado * 100))
      input.linhas.forEach((l: Row, i: number) => {
        const service = byId('agendamento_servicos', l.ag_servico_id)
        if (service) Object.assign(service, { valor: l.valor, desconto_rateado: shares[i] / 100 })
      })
    }
    update('agendamentos', row, { status: 'concluido', comanda_id: id, valor, desconto_rateado, pacote_cliente_id: linked })
    if (!edit && !rows('estoque_movimentos').some(m => m.agendamento_id === row.id && m.tipo === 'saida')) {
      const services = rows('agendamento_servicos').filter(s => s.agendamento_id === row.id)
      for (const service of services.length ? services : [row]) {
        for (const m of rows('servico_produtos').filter(m => m.servico_id === service.servico_id)) {
          insert('estoque_movimentos', { produto_id: m.produto_id, tipo: 'saida', quantidade: m.quantidade,
            motivo: 'Consumo em atendimento', agendamento_id: row.id, comanda_id: id })
        }
      }
    }
  }
  const products: Row[] = []
  for (const item of extras) {
    const existing = byId('comanda_itens', item.item_id)
    if (existing && existing.valor_unit !== item.valor_unit) {
      changes.push({ tipo: 'valor', alvo: 'extra', id: existing.id, descricao: item.descricao, antes: existing.valor_unit, depois: item.valor_unit })
    }
    const row = existing ? Object.assign(existing, item) : insert('comanda_itens', { ...item, id: item.item_id, comanda_id: id })
    if (item.tipo === 'servico') commission(row, true)
    if (!existing && item.tipo === 'produto') products.push({ ...item, preco_unitario: item.valor_unit })
    if (!existing && item.tipo === 'pacote') sellPackage({ ...item, cobranca: 'agora', comanda_id: id,
      venda_id: freshId(), cliente_id: client, desconto: item.desconto_rateado })
  }
  if (products.length) sellProducts(products, client, sum(products, r => r.desconto_rateado), freshId(), id)
  const change = rows('saldo_movimentos').find(m => m.comanda_origem_id === id)
  if (change) {
    if (rows('saldo_movimentos').some(m => m.credito_id === change.id)) fail('O troco desta comanda já foi utilizado.')
    discard('saldo_movimentos', m => m === change)
  }
  payments({ comanda_id: id }, p.pagamentos, client)
  if (p.troco_para_saldo && paid > total && client) {
    const e = studio()
    insert('saldo_movimentos', { tipo: 'credito', cliente_id: client, comanda_origem_id: id, valor: money(paid - total),
      pago_em: now(), expira_em: calcularExpiraEm(now(), e.saldo_expira_ativo ? e.saldo_validade_dias : null) })
  }
  if (edit) {
    const comissoes = [...commissionTotals()].map(([profissional_id, v]) => ({
      profissional_id, nome: byId('users', profissional_id)?.nome, valor: money(v - (before.get(profissional_id) ?? 0)),
    })).filter(c => c.valor)
    const summary = { mudancas: changes, total_antes: totalBefore, total_depois: total, comissoes }
    if (p.simular) fail(JSON.stringify(summary), 'BM001')
    insert('comanda_alteracoes', { ...summary, comanda_id: id, feita_em: now(), feita_por: getUserId() })
  }
  return id
}

function savePermissions(changes: Row[]) {
  for (const c of changes) {
    const table = c.tipo === 'papel' ? 'permissoes_papel' : 'permissoes_membro'
    const key = c.tipo === 'papel' ? 'papel' : 'user_id'
    const old = rows(table).find(r => r[key] === c.alvo && r.chave === c.chave)
    if (old) discard(table, r => r === old)
    if (c.permitido !== null) insert(table, { [key]: c.alvo, chave: c.chave, permitido: c.permitido })
    insert('permissoes_historico', { criado_em: now(), alterado_por: getUserId(), alvo_tipo: c.tipo,
      alvo: c.alvo, chave: c.chave, de: old?.permitido ?? null, para: c.permitido })
  }
}

/** Só funções locais conhecidas. Não há cliente real ou endereço de servidor como alternativa. */
function rpc(fn: string, a: Row) {
  switch (fn) {
    case 'minhas_permissoes': return getPermissions().chaves.map(chave => ({ chave, permitido: true }))
    case 'salvar_permissoes': return savePermissions(a.p_mudancas)
    case 'salvar_preferencia_agenda': member()!.agenda_abre_em = a.p_valor; return null
    case 'definir_minha_meta_mensal': member()!.meta_mensal_pessoal = a.p_valor; return null
    case 'criar_empresa_completo':
      Object.assign(studio(), { nome: a.p_nome, telefone: a.p_telefone, endereco: a.p_endereco })
      return studio().id
    case 'saldo_creditos_cliente': return credits(a.p_cliente)
    case 'saldo_clientes_em_aberto':
    case 'saldo_disponivel_cliente': return sum(credits(a.p_cliente).filter(c => !c.vencido && c.restante > 0), c => c.restante)
    case 'movimentar_estoque':
      insert('estoque_movimentos', { tipo: a.p_tipo, produto_id: a.p_produto, quantidade: a.p_quantidade, motivo: a.p_motivo })
      return byId('produtos', a.p_produto)!.estoque_atual
    case 'registrar_venda_avulsa':
    case 'registrar_venda_avulsa_v2': {
      if (byId('vendas', a.p_venda_id)) return a.p_venda_id
      const venda_id = sellProducts(a.p_itens, a.p_cliente, a.p_desconto, a.p_venda_id)
      payments({ venda_id }, a.p_pagamentos, a.p_cliente)
      return venda_id
    }
    case 'fechar_comanda': return saveTicket(a.p, false)
    case 'editar_comanda_v3': return saveTicket(a.p, true)
    case 'vender_pacote': return sellPackage(a.p)
    case 'excluir_pacote_cliente': return removePackages(a.p_id, false)
    case 'excluir_venda_pacotes': return removePackages(a.p_venda, true)
    case 'excluir_servico': return remove('servicos', byId('servicos', a.p_id)!)
    case 'meus_convites': return rows('convites_equipe').filter(c => c.user_id === getUserId() && c.status === 'pendente')
      .map(c => ({ ...c, empresa_nome: studio().nome, convidado_por_nome: byId('users', c.convidado_por)?.nome }))
    case 'cancelar_convite':
    case 'aceitar_convite':
    case 'recusar_convite': {
      const c = byId('convites_equipe', a.p_convite)
      if (!c || c.status !== 'pendente') fail('Este convite já foi resolvido.')
      c.status = fn === 'cancelar_convite' ? 'cancelado' : fn === 'aceitar_convite' ? 'aceito' : 'recusado'
      insert('equipe_historico', { alvo_nome: c.nome, alvo_user_id: c.user_id, feito_por: getUserId(), criado_em: now(),
        feito_por_nome: byId('users', getUserId())?.nome, acao: 'convite_' + c.status })
      return c.empresa_id
    }
    case 'listar_historico_equipe_cursor':
      return rows('equipe_historico').filter(r => !a.p_antes_em || r.criado_em < a.p_antes_em ||
        (r.criado_em === a.p_antes_em && r.id < a.p_antes_id))
        .sort((x, y) => compare(y.criado_em, x.criado_em) || compare(y.id, x.id)).slice(0, a.p_limite)
    default: fail('Função indisponível na demonstração.', 'PGRST202')
  }
}

/** Identidade fixa por perfil. Nenhuma chamada de autenticação lê ou conserva a senha informada. */
const mockUser = async () => ({ data: { user: { ...byId('users', getUserId()), id: getUserId() } }, error: null })
const noop = async () => ({ data: {}, error: null })
const reads = new Set(['minhas_permissoes', 'meus_convites', 'listar_historico_equipe_cursor',
  'saldo_clientes_em_aberto', 'saldo_disponivel_cliente', 'saldo_creditos_cliente'])
export const supabase = {
  from: (table: string) => new Query(table),
  rpc: async (fn: string, args: Row = {}) => execute(!reads.has(fn), () => ({ data: rpc(fn, args) ?? null })),
  auth: {
    getUser: mockUser, signInWithPassword: mockUser, signUp: mockUser, updateUser: mockUser,
    signOut: noop, resetPasswordForEmail: noop, resend: noop, exchangeCodeForSession: noop,
  },
  storage: { from: () => ({
    upload: async () => ({ error: { message: 'O envio de arquivos está desativado na demonstração.' } }),
    getPublicUrl: () => ({ data: { publicUrl: null } }),
  }) },
}
export function createClient() { return supabase }
export default createClient

/** Formato recebido pelo Dashboard e pelos provedores de sessão do app. */
export async function getAppContext() {
  const empresa = structuredClone(studio())
  return { supabase, user: { id: getUserId() }, empresaId: empresa.id, role, isOwner: role === 'owner',
    permissoes: getPermissions(), empresa, vinculos: [{ empresa_id: empresa.id, nome: empresa.nome }] }
}
