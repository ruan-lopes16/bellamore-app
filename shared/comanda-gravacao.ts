/**
 * @file comanda-gravacao.ts
 * Fechar e editar a comanda "tudo ou nada" pelas funções da migration 090 (`fechar_comanda` e
 * `editar_comanda`), web e app. Contrato campo a campo:
 * docs/superpowers/notes/2026-10-15-contrato-fechar-comanda.md.
 *
 * - `montarPayloadFechamento` / `montarPayloadEdicao` traduzem o estado da tela (itens, vínculos de
 *   pacote, desconto em R$, splits de pagamento) para o JSON da função. Nada que o banco calcula
 *   vai no payload (subtotal, total, desconto da reserva, rateio, valor líquido, datas).
 * - `fecharComandaNoBanco` / `editarComandaNoBanco` chamam a função. Sem a 090 (`PGRST202`, e SÓ
 *   esse código) devolvem `{ via: 'antigo' }` e a tela segue pelo caminho atual em passos (ordem de
 *   deploy livre). Qualquer outro erro vira `ErroGravacaoComanda` com mensagem em português.
 *
 * Idempotência: o `comandaId` só é reaproveitado na nova tentativa depois de "sem resposta" e com o
 * MESMO conteúdo (`assinaturaGravacao`/`chaveDaTentativa`) — se a 1ª chegou a gravar, o banco
 * devolve o id sem duplicar; com conteúdo alterado a tela bloqueia e manda conferir
 * (`tentativaFoiGravada`). O `item_id` de cada extra novo na edição é gerado UMA vez na tela.
 */
import { agruparValoresPorAgendamento } from './comanda';
import { montarPagamentos, type SplitPagamento } from './comanda-fechamento';
import { mensagemErroBanco } from './erros';
import type { ConfigCartoes } from './taxas-cartao';
import { novoUuid } from './uuid';
import { itensACobrar } from './pacotes';

/** O mínimo do client supabase-js usado aqui (`rpc`). Estrutural, como `ClienteDb`. */
export interface ClienteDbRpc {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args?: Record<string, unknown>): any;
}

/**
 * Item da comanda como as duas telas o têm (`ComandaItem` do web e do app, sem os campos de UI).
 * `agendamento`: uma linha por atendimento, ou uma por `agendamento_servicos` (multi-serviço, com
 * `ag_servico_id`). Extras (`servico`/`produto`/`pacote`): `valor` é o unitário. `item_id` = linha de
 * `comanda_itens` (obrigatório na edição: já gravado, ou gerado na tela para o extra novo).
 */
export type ItemComandaTela = {
  tipo: 'agendamento' | 'servico' | 'produto' | 'pacote';
  descricao: string;
  valor: number;
  quantidade: number;
  agendamento_id?: string;
  ag_servico_id?: string;
  servico_id?: string;
  produto_id?: string;
  pacote_id?: string;
  /**
   * Só no pacote "a cobrar" (`itensTelaACobrar`): o `pacote_clientes` pendente que este item cobra.
   * Ausente = pacote novo vendido pela comanda.
   */
  pacote_cliente_id?: string;
  profissional_id?: string | null;
  item_id?: string;
};

/** Estado da tela no momento de fechar uma comanda nova. */
export type EstadoFechamentoComanda = {
  /** Chave da tentativa (`chaveDaTentativa`): nova, ou a da tentativa sem resposta com o mesmo conteúdo. */
  comandaId: string;
  empresaId: string;
  /** `clientes.id`; `'__sem__'`, `''` ou null = cliente avulso. */
  clienteId: string | null;
  /** Desconto MANUAL em R$ (calcularDesconto já converteu o %). Sem a taxa de reserva. */
  desconto: number;
  itens: ItemComandaTela[];
  /**
   * Vínculos de pacote por atendimento (`pacoteLinks` das telas). Chave ausente = não mexe no
   * vínculo gravado; string = vincula; null = desvincula (mesma regra de agruparValoresPorAgendamento).
   */
  pacoteLinks: Record<string, string | null>;
  /** Splits com valor numérico (parseValorBR). */
  splits: SplitPagamento[];
  config: ConfigCartoes;
  /** 109: o troco vira saldo da cliente (só com cliente cadastrada). */
  trocoParaSaldo?: boolean;
};

/** Estado da tela ao salvar a edição de uma comanda fechada (estado completo, não diferença). */
export type EstadoEdicaoComanda = {
  comandaId: string;
  empresaId: string;
  /** Desconto manual em R$ (reaberto como `comandas.desconto − desconto_reserva`). */
  desconto: number;
  /** Todos os atendimentos da comanda e todos os extras (cada extra com `item_id`). */
  itens: ItemComandaTela[];
  /** Splits; o reaberto traz `pagamentoId` e os campos `...Gravado/Gravada`. */
  splits: SplitPagamento[];
  config: ConfigCartoes;
  /**
   * 105: só os vínculos de pacote que MUDARAM nesta edição (`vinculosAlterados`): string vincula,
   * null desvincula. Atendimento fora do mapa mantém o vínculo gravado.
   */
  pacoteLinks?: Record<string, string | null>;
  /** 109: o troco vira saldo da cliente (refeito a cada edição). */
  trocoParaSaldo?: boolean;
  /** 110: agendamentoId → novo início (ISO), só dos atendimentos com dia/hora trocados. */
  datas?: Record<string, string>;
};

export type PayloadLinha = { ag_servico_id: string; valor: number };
export type PayloadAtendimento = {
  agendamento_id: string; valor?: number; linhas?: PayloadLinha[]; pacote_cliente_id?: string | null;
  /** 110: novo início (ISO) quando o dia/hora do atendimento foi trocado na reabertura. */
  data_hora_inicio?: string;
};
export type PayloadItem = {
  item_id?: string; tipo: 'servico' | 'produto' | 'pacote'; descricao: string; quantidade: number; valor_unit: number;
  servico_id: string | null; profissional_id: string | null; produto_id: string | null; pacote_id: string | null;
  /** Só no pacote "a cobrar" (096): cobra o pendente existente em vez de vender outro. Nunca na edição. */
  pacote_cliente_id?: string;
};
export type PayloadPagamento = {
  pagamento_id?: string | null; valor: number; metodo: string; parcelas: number;
  bandeira: string | null; maquininha_id: string | null; taxa_perc: number | null;
  /** 109: cartão com a taxa repassada à cliente (o banco calcula o acréscimo). Só vai quando true. */
  repassar_taxa?: true;
};
export type PayloadFechamento = {
  comanda_id: string; empresa_id: string; cliente_id: string | null; desconto: number;
  atendimentos: PayloadAtendimento[]; itens: PayloadItem[]; pagamentos: PayloadPagamento[];
  /** 109: só vai quando true (sem a 109 a chave é ignorada pelo banco). */
  troco_para_saldo?: true;
};
export type PayloadEdicao = {
  comanda_id: string; empresa_id: string; desconto: number;
  atendimentos: PayloadAtendimento[]; itens: PayloadItem[]; pagamentos: PayloadPagamento[];
  troco_para_saldo?: true;
  /** 110: só confere e devolve o resumo das mudanças (nada fica gravado). */
  simular?: true;
};

const centavos = (v: number) => Math.round(v * 100) / 100;
const uuidOuNull = (v: string | null | undefined) => (v ? v : null);

/** Atendimentos: com linhas (multi-serviço) só as linhas; sem linhas o valor cobrado. */
function montarAtendimentos(itens: ItemComandaTela[], pacoteLinks: Record<string, string | null> | null): PayloadAtendimento[] {
  return agruparValoresPorAgendamento(itens, pacoteLinks ?? {}).map(g => {
    const a: PayloadAtendimento = { agendamento_id: g.agendamentoId };
    if (g.linhasServico.length > 0) {
      a.linhas = g.linhasServico.map(l => ({ ag_servico_id: l.agServicoId, valor: centavos(l.valor) }));
    } else {
      a.valor = centavos(g.novoValorTotal);
    }
    // Presença da chave importa (ausente = não mexe; null = desvincula). Na edição o vínculo é ignorado.
    if (pacoteLinks && 'pacoteClienteId' in g) a.pacote_cliente_id = g.pacoteClienteId ?? null;
    return a;
  });
}

function montarItem(i: ItemComandaTela, comPendente: boolean): PayloadItem {
  const tipo = i.tipo as PayloadItem['tipo'];
  // Pacote "a cobrar": entra com quantidade 1 e o pendente (contrato da 096). Na edição nunca vai.
  const aCobrar = comPendente && tipo === 'pacote' && !!i.pacote_cliente_id;
  const item: PayloadItem = {
    tipo,
    descricao: i.descricao,
    // Pacote é vendido por unidade: arredonda como o caminho antigo (Math.max(1, Math.round(q))).
    quantidade: aCobrar ? 1 : tipo === 'pacote' ? Math.max(1, Math.round(i.quantidade)) : i.quantidade,
    valor_unit: centavos(i.valor),
    servico_id: tipo === 'servico' ? uuidOuNull(i.servico_id) : null,
    profissional_id: tipo === 'servico' ? uuidOuNull(i.profissional_id) : null,
    produto_id: tipo === 'produto' ? uuidOuNull(i.produto_id) : null,
    pacote_id: tipo === 'pacote' ? uuidOuNull(i.pacote_id) : null,
  };
  if (aCobrar) item.pacote_cliente_id = i.pacote_cliente_id;
  return item;
}

// ── Pacote "a cobrar" na comanda (096; web e app) ───────────────────────────────────────────

/**
 * Itens "Pacote X — a cobrar" no formato da tela (`ItemComandaTela`), a partir dos pendentes da
 * cliente (`carregarPendentesCliente`; sem a 096 a lista vem vazia e nada aparece). Valor = o
 * combinado na venda (`valor_pago`), quantidade 1. A tela os mostra com valor e quantidade só
 * leitura (a função recusa valor diferente) e deixa remover (tirar = o pacote continua pendente).
 */
export function itensTelaACobrar(
  pendentes: { id: string; pacote_id: string; nome: string; valor_pago: number }[],
): ItemComandaTela[] {
  return itensACobrar(pendentes).map(i => ({
    tipo: 'pacote' as const,
    descricao: i.descricao,
    valor: i.valor_unit,
    quantidade: 1,
    pacote_id: i.pacote_id,
    pacote_cliente_id: i.pacote_cliente_id,
  }));
}

/**
 * Acrescenta aos itens da comanda os "a cobrar" que ainda não estão nela (pelo `pacote_cliente_id`:
 * a função recusa o mesmo pendente repetido). Nada novo → devolve a própria lista.
 */
export function mesclarItensACobrar<T extends { pacote_cliente_id?: string }>(atuais: T[], novos: T[]): T[] {
  const ja = new Set(atuais.map(i => i.pacote_cliente_id).filter(Boolean));
  const faltam = novos.filter(i => i.pacote_cliente_id && !ja.has(i.pacote_cliente_id));
  return faltam.length === 0 ? atuais : [...atuais, ...faltam];
}

/** Nota embaixo do item "a cobrar" (web e app): valor travado e o que acontece ao tirar. */
export const TEXTO_ITEM_A_COBRAR =
  'Valor combinado na venda do pacote — para dar desconto, use o desconto da comanda. Tirar da comanda: o pacote continua a cobrar.';
/** Rótulo do botão de tirar o item "a cobrar" (title no web, accessibilityLabel no app). */
export const TITULO_TIRAR_A_COBRAR = 'Tirar da comanda (o pacote continua a cobrar)';
/** Caminho antigo (sem a 090) com item "a cobrar": ele venderia outro pacote — recusa antes de gravar. */
export const MSG_A_COBRAR_SEM_090 =
  'Não foi possível cobrar o pacote a cobrar nesta versão do banco. Tire o item da comanda para fechar.';
/** Complemento do erro de carga dos pendentes (a comanda abre sem eles). */
export const AVISO_PENDENTES_NAO_CARREGADOS = 'Os pacotes a cobrar desta cliente não entraram na comanda.';

/** A comanda vende pacote NOVO (exige `pacotes.vender`)? O "a cobrar" exige só `comanda.fechar`. */
export function exigeVenderPacote<T extends { tipo: string; pacote_cliente_id?: string }>(itens: T[]): boolean {
  return itens.some(i => i.tipo === 'pacote' && !i.pacote_cliente_id);
}

/**
 * Pagamentos com valor (> 0): método, parcelas, bandeira e maquininha do cartão, taxa da
 * configuração (taxaDoSplit via montarPagamentos; reaberto inalterado mantém a gravada). Sem
 * nenhum, a lista vai vazia e o banco grava a Cortesia R$ 0 quando o total for zero.
 */
function montarPagamentosPayload(splits: SplitPagamento[], config: ConfigCartoes, comId: boolean): PayloadPagamento[] {
  const validos = splits.filter(s => centavos(s.valor) > 0);
  if (validos.length === 0) return [];
  // Uma linha por split válido, na mesma ordem (o `total` só decide a cortesia automática, que
  // não acontece com split válido — essa o banco cria sozinho).
  const linhas = montarPagamentos(validos, { empresaId: '', config, total: 0 });
  return linhas.map((l, idx) => {
    const p: PayloadPagamento = {
      valor: l.valor, metodo: l.metodo, parcelas: l.parcelas, bandeira: l.bandeira,
      maquininha_id: l.maquininha_id ?? null, taxa_perc: l.taxa_perc,
    };
    if (l.acrescimo_taxa) p.repassar_taxa = true;
    return comId ? { pagamento_id: validos[idx].pagamentoId ?? null, ...p } : p;
  });
}

/** Payload de `fechar_comanda(p)` a partir do estado da tela. */
export function montarPayloadFechamento(e: EstadoFechamentoComanda): PayloadFechamento {
  return {
    comanda_id: e.comandaId,
    empresa_id: e.empresaId,
    cliente_id: e.clienteId && e.clienteId !== '__sem__' ? e.clienteId : null,
    desconto: centavos(e.desconto),
    atendimentos: montarAtendimentos(e.itens, e.pacoteLinks),
    itens: e.itens.filter(i => i.tipo !== 'agendamento').map(i => montarItem(i, true)),
    pagamentos: montarPagamentosPayload(e.splits, e.config, false),
    ...(e.trocoParaSaldo ? { troco_para_saldo: true as const } : {}),
  };
}

/**
 * Payload de `editar_comanda_v2(p)`: o estado COMPLETO depois da edição (o banco compara com o gravado).
 * O cliente não vai. O vínculo de pacote vai só nos atendimentos em `pacoteLinks` (105). Todo extra
 * precisa de `item_id`: o já gravado, ou um gerado na tela para o novo (reaproveitado na nova
 * tentativa) — sem ele, lança.
 */
export function montarPayloadEdicao(e: EstadoEdicaoComanda): PayloadEdicao {
  const itens = e.itens.filter(i => i.tipo !== 'agendamento').map(i => {
    if (!i.item_id) throw new Error(`Item da comanda sem identificador: ${i.descricao}.`);
    return { item_id: i.item_id, ...montarItem(i, false) };
  });
  return {
    comanda_id: e.comandaId,
    empresa_id: e.empresaId,
    desconto: centavos(e.desconto),
    atendimentos: montarAtendimentos(e.itens, e.pacoteLinks && Object.keys(e.pacoteLinks).length > 0 ? e.pacoteLinks : null)
      .map(a => (e.datas?.[a.agendamento_id] ? { ...a, data_hora_inicio: e.datas[a.agendamento_id] } : a)),
    itens,
    pagamentos: montarPagamentosPayload(e.splits, e.config, true),
    ...(e.trocoParaSaldo ? { troco_para_saldo: true as const } : {}),
  };
}

/** Erro de `fechar_comanda`/`editar_comanda`. `semResposta` = a rede caiu: pode ter gravado. */
export class ErroGravacaoComanda extends Error {
  constructor(mensagem: string, readonly code: string | null, readonly semResposta: boolean) {
    super(mensagem);
    this.name = 'ErroGravacaoComanda';
  }
}

export type ResultadoGravacaoComanda = { via: 'funcao' } | { via: 'antigo' };

type ErroRpc = { code?: string | null; message?: string | null } | null | undefined;

/**
 * Converte o erro da função: as mensagens de regra (P0001) e de permissão (42501) da 090 já vêm em
 * português, prontas para a tela; uma recusa de RLS em inglês vira o aviso padrão de permissão.
 * Qualquer outro código passa por `mensagemErroBanco`: tradução fixa (PGRST301 = sessão expirada,
 * 22P02, 23505, 57014...) ou mensagem genérica em português (o texto técnico fica no console).
 */
export function erroDaFuncao(e: NonNullable<ErroRpc>, acao: string, semRespostaMsg: string): ErroGravacaoComanda {
  if (!e.code) return new ErroGravacaoComanda(semRespostaMsg, null, true);
  const msg = e.message ?? '';
  const daFuncao = (e.code === 'P0001' || e.code === '42501') && !!msg && !/row-level security/i.test(msg);
  return new ErroGravacaoComanda(daFuncao ? msg : mensagemErroBanco(e, acao), e.code, false);
}

/** Recusa da função porque outra aba/aparelho já fechou a comanda do atendimento. */
export function ehComandaJaFechada(e: unknown): boolean {
  return e instanceof ErroGravacaoComanda && e.message.includes('já teve a comanda fechada');
}

/** Mesmo texto no web e no app quando o atendimento já tem comanda (função ou caminho antigo). */
export const AVISO_COMANDA_JA_FECHADA = 'Este atendimento já teve a comanda fechada. Recarregue o dia para ver a comanda existente.';

/**
 * Mensagem de erro de `fechar_comanda`/`editar_comanda` para a tela (web e app, mesmo texto). As
 * mensagens da função já vêm em português; "já teve a comanda fechada" ganha a orientação de recarregar.
 */
export function mensagemFalhaGravacao(e: unknown, acao: string): string {
  if (ehComandaJaFechada(e)) return AVISO_COMANDA_JA_FECHADA;
  return e instanceof Error && e.message ? e.message : `Não foi possível ${acao}.`;
}

// ── Nova tentativa depois de "sem resposta" (comanda e venda, web e app) ───────────────────────
//
// A chave (`comanda_id` de fechar_comanda, `p_venda_id` da registrar_venda_avulsa_v2) só é
// reaproveitada quando a tentativa anterior ficou SEM RESPOSTA (pode ter gravado) e o conteúdo é o
// MESMO: aí o banco devolve a gravação antiga sem duplicar, e ela é igual ao que a tela mostra. Com
// conteúdo diferente, a mesma chave devolveria a gravação antiga como sucesso — a tela mostraria e
// recibaria o estado novo sem ele ter sido gravado. Então bloqueia e manda conferir (Recarregar).
// Sem pendente, cada tentativa usa chave nova (erro definitivo = nada gravado).

/** Tentativa que ficou sem resposta: a chave usada, o que foi enviado e de qual cartão/carrinho. */
export type TentativaSemResposta = { chave: string; assinatura: string; cartao: string };

/** Ordena as chaves dos objetos (recursivo) e descarta `undefined`: mesmo conteúdo = mesmo texto. */
function formaEstavel(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(formaEstavel);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().filter(k => o[k] !== undefined).map(k => [k, formaEstavel(o[k])]));
  }
  return v;
}

/** O que foi enviado, sem a chave, em forma estável: a nova tentativa só reaproveita a chave com o MESMO conteúdo. */
export function assinaturaGravacao(payload: object): string {
  const { comanda_id: _c, p_venda_id: _v, ...resto } = payload as Record<string, unknown>;
  return JSON.stringify(formaEstavel(resto));
}

/**
 * Chave da próxima tentativa: sem pendente (ou pendente de outro cartão) → chave nova; pendente do
 * mesmo cartão com a mesma assinatura → a chave dele; assinatura diferente → `null` (bloquear e
 * mostrar `AVISO_REPETIR_ALTERADO` com o botão Recarregar, sem chamar o banco).
 */
export function chaveDaTentativa(pendente: TentativaSemResposta | null, cartao: string, assinatura: string): string | null {
  if (!pendente || pendente.cartao !== cartao) return novoUuid();
  return pendente.assinatura === assinatura ? pendente.chave : null;
}

/** O mínimo do client supabase-js para a conferência (só leitura). Estrutural. */
export interface ClienteDbLeitura {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(tabela: string): any;
}

/**
 * Só leitura: a comanda/venda gravada com esta chave existe? Quem fechou enxerga a comanda
 * (`profissional_id = auth.uid()`, 089) e quem vendeu enxerga a venda (086). Erro de leitura lança
 * (a tela mantém a pendência e mostra a mensagem).
 */
export async function tentativaFoiGravada(db: ClienteDbLeitura, tabela: 'comandas' | 'vendas', chave: string): Promise<boolean> {
  const { data, error } = await db.from(tabela).select('id').eq('id', chave).limit(1);
  if (error) throw new Error(mensagemErroBanco(error, tabela === 'comandas' ? 'conferir a comanda' : 'conferir a venda'));
  return Array.isArray(data) && data.length > 0;
}

export const AVISO_REPETIR_ALTERADO =
  'Sem resposta do servidor na tentativa anterior: ela pode ter sido gravada como estava. ' +
  'Confira antes de repetir — toque em Recarregar.';
export const AVISO_COMANDA_JA_GRAVADA = 'Essa comanda já tinha sido fechada.';
export const AVISO_VENDA_JA_GRAVADA = 'Essa venda já tinha sido registrada.';

const SEM_RESPOSTA_FECHAR = 'Sem resposta do servidor: a comanda pode ter sido fechada. Confira antes de repetir.';
const SEM_RESPOSTA_EDITAR = 'Sem resposta do servidor: a alteração da comanda pode ter sido salva. Confira antes de repetir.';

/**
 * Fecha a comanda numa transação (`fechar_comanda`, 090). `{ via: 'antigo' }` = a função não existe
 * (PGRST202): a tela grava pelo caminho atual. Lança `ErroGravacaoComanda` em qualquer outro erro.
 */
export async function fecharComandaNoBanco(db: ClienteDbRpc, payload: PayloadFechamento): Promise<ResultadoGravacaoComanda> {
  const { data, error } = await db.rpc('fechar_comanda', { p: payload });
  if (error?.code === 'PGRST202') return { via: 'antigo' };
  if (error) throw erroDaFuncao(error, 'fechar a comanda', SEM_RESPOSTA_FECHAR);
  if (typeof data !== 'string' || !data) throw new ErroGravacaoComanda('Não foi possível fechar a comanda.', null, false);
  return { via: 'funcao' };
}

/**
 * Vínculos de pacote que mudaram na edição (105): compara o mapa reaberto do banco com o atual.
 * Ausente no original = sem vínculo. Devolve só os atendimentos com vínculo diferente.
 */
export function vinculosAlterados(
  originais: Record<string, string | null | undefined>,
  atuais: Record<string, string | null | undefined>,
): Record<string, string | null> {
  const r: Record<string, string | null> = {};
  for (const id of new Set([...Object.keys(originais), ...Object.keys(atuais)])) {
    const antes = originais[id] ?? null;
    const depois = id in atuais ? atuais[id] ?? null : antes;
    if (antes !== depois) r[id] = depois;
  }
  return r;
}

/**
 * Desvincular na edição (105): o valor gravado do atendimento coberto é R$ 0,00, então o valor volta
 * ao preço de tabela do serviço de cada linha (`precoDoServico`). Linha sem serviço no catálogo fica
 * como está (a pessoa digita o valor). Devolve a própria lista quando nada muda.
 */
export function restaurarValoresPeloCatalogo<T extends { tipo: string; agendamento_id?: string; servico_id?: string; valor: number }>(
  itens: T[], ids: string[], precoDoServico: (servicoId: string) => number | undefined,
): T[] {
  let mudou = false;
  const novos = itens.map(i => {
    if (i.tipo !== 'agendamento' || !i.agendamento_id || !ids.includes(i.agendamento_id) || !i.servico_id) return i;
    const preco = precoDoServico(i.servico_id);
    if (preco === undefined || preco === i.valor) return i;
    mudou = true;
    return { ...i, valor: preco };
  });
  return mudou ? novos : itens;
}

/** Selo do vínculo reaberto cujo pacote não está mais entre os ativos (ex.: esgotou com esta sessão). */
export const ROTULO_SESSAO_PACOTE = 'Sessão de pacote';

/** Vincular/desvincular pacote na edição sem a 105 no banco: nada é gravado. */
export const MSG_VINCULO_EDICAO_SEM_105 =
  'Para mudar o pacote de uma comanda já fechada, o banco precisa da atualização 105. Desfaça a mudança do pacote para salvar o resto.';

export const MSG_DATA_SEM_110 = 'Para trocar o dia de uma comanda fechada, o banco precisa da atualização 110.';

/**
 * Salva a edição de comanda fechada numa transação: `editar_comanda_v3` (110: troca de dia, ajustes no
 * mês atual e histórico), senão `editar_comanda_v2` (105, com vínculo de pacote), senão `editar_comanda`
 * (090/093). Troca de dia sem a 110 e mudança de vínculo sem a 105 são recusadas (a 093 ignora o vínculo
 * e gravaria o atendimento zerado sem ele). Sem nenhuma: `{ via: 'antigo' }`.
 */
export async function editarComandaNoBanco(db: ClienteDbRpc, payload: PayloadEdicao): Promise<ResultadoGravacaoComanda> {
  const v3 = await db.rpc('editar_comanda_v3', { p: payload });
  if (!v3.error) return { via: 'funcao' };
  if (v3.error.code !== 'PGRST202') throw erroDaFuncao(v3.error, 'editar a comanda', SEM_RESPOSTA_EDITAR);
  if (payload.atendimentos.some(a => a.data_hora_inicio)) {
    throw new ErroGravacaoComanda(MSG_DATA_SEM_110, 'PGRST202', false);
  }
  const v2 = await db.rpc('editar_comanda_v2', { p: payload });
  if (!v2.error) return { via: 'funcao' };
  if (v2.error.code !== 'PGRST202') throw erroDaFuncao(v2.error, 'editar a comanda', SEM_RESPOSTA_EDITAR);
  if (payload.atendimentos.some(a => 'pacote_cliente_id' in a)) {
    throw new ErroGravacaoComanda(MSG_VINCULO_EDICAO_SEM_105, 'PGRST202', false);
  }
  const { error } = await db.rpc('editar_comanda', { p: payload });
  if (error?.code === 'PGRST202') return { via: 'antigo' };
  if (error) throw erroDaFuncao(error, 'editar a comanda', SEM_RESPOSTA_EDITAR);
  return { via: 'funcao' };
}
