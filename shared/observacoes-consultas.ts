/**
 * @file observacoes-consultas.ts
 * Leitura e gravação das observações de atendimento (migration 115), iguais no web e no app.
 * Sem a 115 no banco, `carregarModelosObs` devolve `disponivel: false` e as telas escondem tudo.
 */
import { mensagemErroBanco } from './erros';
import { buscarTodasOuLancar, type ClienteDb } from './kpis-financeiros-consultas';
import type { ClienteDbRpc } from './pacotes-venda';
import { chaveDiaBRT } from './periodos';
import {
  lerAndamento, lerCampos,
  type CampoObs, type ModeloObs, type Mudanca, type ObservacaoCliente, type Rascunho, type ServicoObs,
} from './observacoes';

export type ClienteDbObs = ClienteDb & ClienteDbRpc;
type ErroDb = { code?: string | null; message?: string | null } | null | undefined;
type Linha = Record<string, unknown>;

/** A 115 não foi rodada: tabela, função ou coluna não existe. */
export function semMigration115(e: ErroDb): boolean {
  if (!e) return false;
  return ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703'].includes(e.code ?? '')
    || /could not find the (function|table)/i.test(e.message ?? '');
}

const um = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Colunas da observação. O nome de quem anotou é opcional: o cron não precisa dele. */
export const SELECT_OBSERVACAO = 'id, cliente_id, servico_id, valores, andamento, atualizado_em';
const COM_AUTOR = `${SELECT_OBSERVACAO}, autor:users!observacoes_cliente_atualizado_por_fkey(nome)`;
export const SELECT_MODELO = 'categoria, categoria_id, servico_id, usa_servico_id, campos, atualizado_em';

export function mapearObservacao(l: Linha): ObservacaoCliente {
  return {
    id: String(l.id), cliente_id: String(l.cliente_id), servico_id: String(l.servico_id),
    valores: (l.valores && typeof l.valores === 'object' && !Array.isArray(l.valores) ? l.valores : {}) as ObservacaoCliente['valores'],
    andamento: lerAndamento(l.andamento),
    atualizado_em: String(l.atualizado_em),
    autor: um(l.autor as { nome: string } | null)?.nome ?? null,
  };
}
export function mapearModelo(l: Linha): ModeloObs {
  const t = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    categoria: t(l.categoria), categoria_id: t(l.categoria_id), servico_id: t(l.servico_id),
    usa_servico_id: t(l.usa_servico_id), campos: lerCampos(l.campos), atualizado_em: String(l.atualizado_em),
  };
}

export type ServicoComStatus = ServicoObs & { ativo: boolean };
export type ModelosObs = { disponivel: boolean; servicos: ServicoComStatus[]; modelos: ModeloObs[] };

/** Serviços da empresa (ativos ou não) e os campos configurados. Lança mensagem em português. */
export async function carregarModelosObs(db: ClienteDb, empresaId: string): Promise<ModelosObs> {
  const [servicos, rModelos] = await Promise.all([
    buscarTodasOuLancar<ServicoComStatus>((de, ate) => db.from('servicos')
      .select('id, nome, categoria, categoria_id, ativo, personalizada:categorias_servico(nome,cor)').eq('empresa_id', empresaId).order('nome').order('id').range(de, ate)),
    db.from('observacao_modelos').select(SELECT_MODELO).eq('empresa_id', empresaId),
  ]);
  if (rModelos.error) {
    if (semMigration115(rModelos.error)) return { disponivel: false, servicos, modelos: [] };
    throw new Error(mensagemErroBanco(rModelos.error, 'carregar os campos das observações'));
  }
  return { disponivel: true, servicos, modelos: ((rModelos.data ?? []) as Linha[]).map(mapearModelo) };
}

const LOTE_CLIENTES = 80;

/** Observações das clientes pedidas (de todos os serviços). Só chamar com `disponivel`. */
export async function carregarObservacoes(db: ClienteDb, empresaId: string, clienteIds: string[]): Promise<ObservacaoCliente[]> {
  const ids = [...new Set(clienteIds.filter(Boolean))];
  const lotes = Array.from({ length: Math.ceil(ids.length / LOTE_CLIENTES) }, (_, i) => ids.slice(i * LOTE_CLIENTES, (i + 1) * LOTE_CLIENTES));
  const respostas = await Promise.all(lotes.map(lote => db.from('observacoes_cliente')
    .select(COM_AUTOR).eq('empresa_id', empresaId).in('cliente_id', lote).order('atualizado_em', { ascending: false })));
  const erro = respostas.find(r => r.error)?.error;
  if (erro) throw new Error(mensagemErroBanco(erro, 'carregar as observações'));
  return respostas.flatMap(r => ((r.data ?? []) as Linha[]).map(mapearObservacao));
}

export type ItemHistorico = { id: string; dia: string; autor: string | null; mudancas: Mudanca[] };

/** As 30 mudanças mais recentes de uma observação. */
export async function carregarHistoricoObs(db: ClienteDb, observacaoId: string): Promise<ItemHistorico[]> {
  const { data, error } = await db.from('observacoes_cliente_historico')
    .select('id, em, mudancas, autor:users!observacoes_cliente_historico_por_fkey(nome)')
    .eq('observacao_id', observacaoId).order('em', { ascending: false }).limit(30);
  if (error) throw new Error(mensagemErroBanco(error, 'carregar o histórico da observação'));
  return ((data ?? []) as Linha[]).map(l => ({
    id: String(l.id), dia: chaveDiaBRT(String(l.em)), autor: um(l.autor as { nome: string } | null)?.nome ?? null,
    mudancas: (Array.isArray(l.mudancas) ? l.mudancas : [])
      .filter((m): m is Mudanca => Array.isArray(m) && m.length === 3 && m.every(x => typeof x === 'string')),
  }));
}

/** Grava a observação e o que mudou. @returns o novo `atualizado_em`. Lança mensagem em português. */
export async function salvarObservacao(db: ClienteDbRpc, p: {
  clienteId: string; servicoId: string; rascunho: Rascunho; mudancas: Mudanca[]; base: string | null;
}): Promise<string> {
  const { data, error } = await db.rpc('salvar_observacao_cliente', {
    p_cliente: p.clienteId, p_servico: p.servicoId, p_valores: p.rascunho.valores, p_andamento: p.rascunho.andamento,
    p_mudancas: p.mudancas, p_base: p.base,
  });
  if (error) throw new Error(mensagemErroBanco(error, 'salvar a observação'));
  return String(data);
}

/** Onde os campos valem: uma categoria (fixa ou personalizada) ou um serviço. */
export type AlvoModelo = { categoria: string; personalizada: boolean } | { servicoId: string };

/** Grava a lista de campos de um alvo. `usa` liga o serviço à observação de outro. */
export async function salvarModeloObs(db: ClienteDbRpc, p: {
  empresaId: string; alvo: AlvoModelo; campos: CampoObs[]; usa?: string | null; base: string | null;
}): Promise<string> {
  const { data, error } = await db.rpc('salvar_modelo_observacao', {
    p_empresa: p.empresaId,
    p_categoria: 'categoria' in p.alvo && !p.alvo.personalizada ? p.alvo.categoria : null,
    p_categoria_id: 'categoria' in p.alvo && p.alvo.personalizada ? p.alvo.categoria : null,
    p_servico: 'servicoId' in p.alvo ? p.alvo.servicoId : null,
    p_campos: p.campos, p_usa: p.usa ?? null, p_base: p.base,
  });
  if (error) throw new Error(mensagemErroBanco(error, 'salvar os campos'));
  return String(data);
}

/** Quantas clientes têm algo anotado num campo, para avisar antes de remover. `null` = não deu para contar. */
export async function contarAnotacoesDoCampo(db: ClienteDb, empresaId: string, campoId: string): Promise<number | null> {
  if (!/^\w+$/.test(campoId)) return null;
  const { count, error } = await db.from('observacoes_cliente').select('id', { count: 'exact', head: true })
    .eq('empresa_id', empresaId).not(`valores->${campoId}`, 'is', null);
  return error ? null : count ?? 0;
}

// ── Fotos (bucket privado `observacoes`) ──────────────────────

export const BUCKET_FOTOS_OBS = 'observacoes';
/** Lado maior da foto depois de reduzida, antes de enviar. */
export const LADO_MAXIMO_FOTO = 1280;
export const caminhoFotoObs = (empresaId: string, clienteId: string, id: string): string => `${empresaId}/${clienteId}/${id}.jpg`;

// ── Aviso antes do horário (colunas de `empresas`) ────────────

export type ConfigAviso = { antecedencia: number; comObservacao: boolean };
export const AVISO_PADRAO: ConfigAviso = { antecedencia: 30, comObservacao: true };
export const ANTECEDENCIAS: readonly { valor: number; rotulo: string }[] = [
  { valor: 15, rotulo: '15 min' }, { valor: 30, rotulo: '30 min' }, { valor: 60, rotulo: '1 hora' }, { valor: 120, rotulo: '2 horas' },
];
export const rotuloAntecedencia = (min: number): string => ANTECEDENCIAS.find(a => a.valor === min)?.rotulo ?? `${min} min`;

/** Frase da preferência, igual nas duas plataformas: "30 min antes de cada atendimento". */
export const fraseDoAviso = (c: ConfigAviso | null | undefined): string => `${rotuloAntecedencia((c ?? AVISO_PADRAO).antecedencia)} antes de cada atendimento`;

/** Configuração da empresa, ou `null` sem a 115. */
export async function carregarConfigAviso(db: ClienteDb, empresaId: string): Promise<ConfigAviso | null> {
  const { data, error } = await db.from('empresas').select('aviso_antecedencia_min, aviso_com_observacao').eq('id', empresaId).maybeSingle();
  if (error) {
    if (semMigration115(error)) return null;
    throw new Error(mensagemErroBanco(error, 'carregar a configuração do aviso'));
  }
  return data ? { antecedencia: data.aviso_antecedencia_min ?? 30, comObservacao: data.aviso_com_observacao !== false } : null;
}

/** Só a dona: o banco recusa as outras pessoas. */
export async function salvarConfigAviso(db: ClienteDb, empresaId: string, c: ConfigAviso): Promise<void> {
  const { data, error } = await db.from('empresas')
    .update({ aviso_antecedencia_min: c.antecedencia, aviso_com_observacao: c.comObservacao }).eq('id', empresaId).select('id');
  if (error) throw new Error(mensagemErroBanco(error, 'mudar o aviso'));
  if (!data?.length) throw new Error('Só a dona pode mudar o aviso.');
}
