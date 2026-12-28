/**
 * Acesso ao banco do Estoque (web e app). Toda consulta LANÇA erro em vez de devolver lista vazia.
 * A movimentação manual passa pela função `movimentar_estoque` (migration 088: trava e recusa
 * saída maior que o saldo); sem a 088 (`PGRST202`) usa o caminho antigo.
 */
import { buscarTodasOuLancar, type ClienteDb } from './kpis-financeiros-consultas';
import { limitesMes } from './periodos';
import { mensagemErroBanco } from './erros';
import { normalizarUnidadesVisiveis } from './estoque';
import { erroMotivoSaida, resumoPorMotivo, textoMotivo, type LinhaMotivo, type MotivoSaida } from './estoque-motivos';
import { CATEGORIA_DESPESA_ESTOQUE, type PayloadCompra } from './estoque-compra';

export type ProdutoEstoque = {
  id: string; empresa_id: string; nome: string; categoria: string; unidade: string; qtd_por_unidade: number;
  estoque_atual: number; estoque_minimo: number; preco_custo: number; preco_venda: number;
  tipo: 'material' | 'venda'; ativo: boolean;
  /** Só com a migration 114; nulo = automático pelo nome. */
  icone?: string | null; icone_cor?: string | null;
};

export type MovimentoEstoque = {
  id: string; tipo: 'entrada' | 'saida' | 'ajuste'; quantidade: number; motivo: string | null; created_at: string;
  agendamento_id: string | null; produto_id: string; produto: { nome: string; unidade: string; preco_custo?: number } | null;
  /** Só com a migration 112 (e 090, para a comanda). */
  comanda_id?: string | null; motivo_tipo?: string | null; valor_custo?: number | null;
};

/** Cliente do banco com `rpc` (a função da 088). Estrutural. */
export type ClienteDbEstoque = ClienteDb & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args?: Record<string, unknown>): any;
};

const num = (v: unknown, padrao = 0) => { const n = Number(v); return Number.isFinite(n) ? n : padrao; };

/** Produtos ativos da empresa (ordem categoria/nome), com os numéricos convertidos. */
export async function carregarProdutosEstoque(db: ClienteDb, empresaId: string): Promise<ProdutoEstoque[]> {
  const linhas = await buscarTodasOuLancar<Record<string, unknown>>((de, ate) => db.from('produtos')
    .select('*')
    .eq('empresa_id', empresaId).eq('ativo', true)
    .order('categoria').order('nome').order('id')
    .range(de, ate));
  return linhas.map(p => ({
    ...(p as unknown as ProdutoEstoque),
    estoque_atual: num(p.estoque_atual),
    estoque_minimo: num(p.estoque_minimo),
    preco_custo: num(p.preco_custo),
    preco_venda: num(p.preco_venda),
    qtd_por_unidade: num(p.qtd_por_unidade, 1) || 1,
  }));
}

const COLUNAS_MOVIMENTO = 'id, tipo, quantidade, motivo, created_at, agendamento_id, produto_id, produto:produtos(nome, unidade)';
const COLUNAS_MOVIMENTO_112 = 'id, tipo, quantidade, motivo, created_at, agendamento_id, comanda_id, motivo_tipo, valor_custo, produto_id, produto:produtos(nome, unidade, preco_custo)';

/** Movimentos do mês 'yyyy-MM' (limites em Brasília), mais recentes primeiro. */
export async function carregarMovimentosMes(db: ClienteDb, empresaId: string, mesChave: string): Promise<MovimentoEstoque[]> {
  const { startIso, endIso } = limitesMes(mesChave);
  const buscar = (colunas: string) => buscarTodasOuLancar<Record<string, unknown>>((de, ate) => db.from('estoque_movimentos')
    .select(colunas)
    .eq('empresa_id', empresaId)
    .gte('created_at', startIso).lte('created_at', endIso)
    .order('created_at', { ascending: false }).order('id')
    .range(de, ate));
  let linhas: Record<string, unknown>[];
  try {
    linhas = await buscar(COLUNAS_MOVIMENTO_112);
  } catch (e) {
    // Sem a 112 o PostgREST recusa o SELECT inteiro: refaz com as colunas de antes.
    if (!/motivo_tipo|valor_custo|comanda_id/.test(e instanceof Error ? e.message : '')) throw e;
    linhas = await buscar(COLUNAS_MOVIMENTO);
  }
  return linhas.map(m => ({
    ...(m as unknown as MovimentoEstoque),
    quantidade: num(m.quantidade),
    valor_custo: m.valor_custo === null || m.valor_custo === undefined ? null : num(m.valor_custo),
  }));
}

const SEM_RESPOSTA = 'Sem resposta do servidor: a movimentação pode ter sido registrada. Confira em Movimentações antes de repetir.';
const fmtSaldo = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/**
 * Entrada ou saída manual. Pela função da 088 (saldo conferido e travado no banco; devolve o saldo
 * real). Sem a 088 (`PGRST202`): confere o saldo da tela e grava o movimento (o trigger baixa o
 * saldo). Lança `Error` com a mensagem para a tela.
 */
export async function movimentarEstoque(
  db: ClienteDbEstoque,
  d: { empresaId: string; produto: { id: string; estoque_atual: number; nome: string; unidade: string }; tipo: 'entrada' | 'saida'; quantidade: number; motivo: string },
): Promise<{ novoSaldo: number }> {
  if (!(d.quantidade > 0)) throw new Error('Informe uma quantidade maior que zero.');
  if (d.quantidade > 9999999.999) throw new Error('Quantidade grande demais.');
  const motivo = d.motivo.trim();
  const { data, error } = await db.rpc('movimentar_estoque', {
    p_produto: d.produto.id, p_tipo: d.tipo, p_quantidade: d.quantidade, p_motivo: motivo,
  });
  if (error?.code !== 'PGRST202') {
    if (error) throw new Error(error.code ? mensagemErroBanco(error, 'movimentar o estoque') : SEM_RESPOSTA);
    const saldo = Number(data);
    if (data === null || data === undefined || !Number.isFinite(saldo)) throw new Error(SEM_RESPOSTA);
    return { novoSaldo: saldo };
  }

  // Sem a 088: caminho antigo, saldo conferido contra o que a tela mostra.
  if (d.tipo === 'saida' && d.quantidade > d.produto.estoque_atual) {
    throw new Error(`Estoque insuficiente: ${d.produto.nome} (restam ${fmtSaldo(d.produto.estoque_atual)} ${d.produto.unidade})`);
  }
  const { error: eIns } = await db.from('estoque_movimentos').insert({
    produto_id: d.produto.id, empresa_id: d.empresaId, tipo: d.tipo, quantidade: d.quantidade, motivo: motivo || null,
  });
  if (eIns) throw new Error(eIns.code ? mensagemErroBanco(eIns, 'movimentar o estoque') : SEM_RESPOSTA);
  const novo = d.tipo === 'entrada' ? d.produto.estoque_atual + d.quantidade : d.produto.estoque_atual - d.quantidade;
  return { novoSaldo: Math.round(novo * 1000) / 1000 };
}

/**
 * Saída com motivo (migration 112). `texto` legível vai em `motivo`; a chave, em `motivo_tipo`. Sem a
 * 112 (`PGRST202`) grava pela `movimentarEstoque` só com o texto. Lança `Error` com a mensagem.
 */
export async function registrarSaida(
  db: ClienteDbEstoque,
  d: { empresaId: string; produto: { id: string; estoque_atual: number; nome: string; unidade: string }; quantidade: number; motivo: MotivoSaida | null; detalhe: string },
): Promise<{ novoSaldo: number }> {
  const erro = erroMotivoSaida(d.motivo, d.detalhe);
  if (erro) throw new Error(erro);
  if (!(d.quantidade > 0)) throw new Error('Informe uma quantidade maior que zero.');
  const motivo = textoMotivo(d.motivo!, d.detalhe);
  const { data, error } = await db.rpc('registrar_saida_estoque', {
    p_produto: d.produto.id, p_quantidade: d.quantidade, p_motivo_tipo: d.motivo, p_motivo: motivo,
  });
  if (error?.code === 'PGRST202') return movimentarEstoque(db, { ...d, tipo: 'saida', motivo });
  if (error) throw new Error(error.code ? mensagemErroBanco(error, 'movimentar o estoque') : SEM_RESPOSTA);
  const saldo = Number(data);
  if (data === null || data === undefined || !Number.isFinite(saldo)) throw new Error(SEM_RESPOSTA);
  return { novoSaldo: saldo };
}

/** A migration 112 foi aplicada? Sem ela as telas escondem "Comprei". */
export async function carregarComprasDisponiveis(db: ClienteDb, empresaId: string): Promise<boolean> {
  const { error } = await db.from('estoque_compras').select('id').eq('empresa_id', empresaId).limit(1);
  if (!error) return true;
  if (tabelaInexistente(error)) return false;
  throw new Error(mensagemErroBanco(error, 'carregar as compras'));
}

/**
 * Grava a compra (tudo ou nada). O `id` nasce na tela: se a resposta se perder, repetir com o MESMO id
 * não duplica (`repetida: true`).
 */
export async function registrarCompra(db: ClienteDbEstoque, payload: PayloadCompra): Promise<{ repetida: boolean; valorTotal: number }> {
  const { data, error } = await db.rpc('registrar_compra_estoque', { p_compra: payload });
  if (error?.code === 'PGRST202') throw new Error('Falta aplicar a migration 112 (compras de estoque) no Supabase.');
  if (error) {
    throw new Error(error.code ? mensagemErroBanco(error, 'registrar a compra')
      : 'Sem resposta do servidor. Toque em registrar de novo: a mesma compra não é gravada duas vezes.');
  }
  return { repetida: data?.repetida === true, valorTotal: num(data?.valor_total) };
}

export type DinheiroEstoque = {
  /** Despesas "Produtos / Insumos" pagas no mês (pelo dia do pagamento, como no Financeiro). */
  pagas: number;
  /** Todas as contas "Produtos / Insumos" ainda pendentes, de qualquer mês. */
  aPagar: number;
  proximas: { id: string; descricao: string; valor: number; vencimento: string | null; parcela: string | null }[];
  /** Vendas de produtos no mês, já com desconto. */
  vendas: number;
  custoVendido: number;
  motivos: LinhaMotivo[];
};

/** Números da aba Dinheiro no mês 'yyyy-MM'. Exige `financeiro.ver` (as policies devolvem vazio sem ela). */
export async function carregarDinheiroEstoque(db: ClienteDb, empresaId: string, mesChave: string): Promise<DinheiroEstoque> {
  const l = limitesMes(mesChave);
  const despesas = (filtrar: (q: ReturnType<ClienteDb['from']>) => ReturnType<ClienteDb['from']>) =>
    buscarTodasOuLancar<Record<string, unknown>>((de, ate) => filtrar(db.from('despesas')
      .select('id, descricao, valor, data_vencimento, parcela_atual, total_parcelas')
      .eq('empresa_id', empresaId).eq('categoria', CATEGORIA_DESPESA_ESTOQUE))
      .order('data_vencimento').order('id').range(de, ate));
  const [pagas, pendentes, vendas, movimentos] = await Promise.all([
    despesas(q => q.eq('status', 'pago').gte('data_pagamento', l.startDate).lte('data_pagamento', l.endDate)),
    despesas(q => q.eq('status', 'pendente')),
    // `!inner`: só vendas com produto (a venda de pacote também mora em `vendas`).
    buscarTodasOuLancar<Record<string, unknown>>((de, ate) => db.from('vendas')
      .select('id, valor_total, desconto, venda_itens!inner(id)')
      .eq('empresa_id', empresaId).gte('created_at', l.startIso).lte('created_at', l.endIso)
      .order('created_at').order('id').range(de, ate)),
    carregarMovimentosMes(db, empresaId, mesChave),
  ]);
  const somar = (ls: Record<string, unknown>[], f: (x: Record<string, unknown>) => number) =>
    ls.reduce((s, x) => s + Math.round(f(x) * 100), 0) / 100;
  const motivos = resumoPorMotivo(movimentos);
  return {
    pagas: somar(pagas, x => num(x.valor)),
    aPagar: somar(pendentes, x => num(x.valor)),
    proximas: pendentes.map(x => ({
      id: String(x.id), descricao: String(x.descricao ?? ''), valor: num(x.valor),
      vencimento: (x.data_vencimento as string | null) ?? null,
      parcela: x.total_parcelas ? `${num(x.parcela_atual, 1)}/${num(x.total_parcelas)}` : null,
    })),
    vendas: somar(vendas, x => num(x.valor_total) - num(x.desconto)),
    custoVendido: motivos.find(m => m.key === 'venda')?.custo ?? 0,
    motivos: motivos.filter(m => m.key !== 'venda'),
  };
}

/** Tabela inexistente (a migration não foi rodada). */
const tabelaInexistente = (e: { code?: string | null; message?: string | null }) =>
  e.code === 'PGRST205' || e.code === '42P01' || /could not find the table/i.test(e.message ?? '');

/**
 * Unidades visíveis da empresa. `unidades: null` = usar o padrão; `disponivel: false` = sem a 088
 * (a tela esconde o ajuste de unidades).
 */
export async function carregarUnidadesVisiveis(db: ClienteDb, empresaId: string): Promise<{ unidades: string[] | null; disponivel: boolean }> {
  const { data, error } = await db.from('estoque_unidades_empresa').select('unidades').eq('empresa_id', empresaId);
  if (error) {
    if (tabelaInexistente(error)) return { unidades: null, disponivel: false };
    throw new Error(mensagemErroBanco(error, 'carregar as unidades de medida'));
  }
  const linha = (data ?? [])[0] as { unidades?: string[] } | undefined;
  const unidades = linha?.unidades ? normalizarUnidadesVisiveis(linha.unidades) : [];
  return { unidades: unidades.length > 0 ? unidades : null, disponivel: true };
}

/** Grava as unidades visíveis (normalizadas). Devolve a lista gravada. */
export async function salvarUnidadesVisiveis(db: ClienteDb, empresaId: string, unidades: string[]): Promise<string[]> {
  const lista = normalizarUnidadesVisiveis(unidades);
  if (lista.length === 0) throw new Error('Deixe pelo menos uma unidade ligada.');
  const { data, error } = await db.from('estoque_unidades_empresa')
    .upsert({ empresa_id: empresaId, unidades: lista, atualizado_em: new Date().toISOString() })
    .select('empresa_id');
  if (error) throw new Error(mensagemErroBanco(error, 'ajustar as unidades'));
  if (!data || data.length === 0) throw new Error('Você não tem permissão para ajustar as unidades. Fale com a dona ou a gestora.');
  return lista;
}
