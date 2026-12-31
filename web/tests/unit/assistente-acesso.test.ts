import { describe, expect, it } from 'vitest';
import { alcanceDoPedido, avisosDeAcesso, veEquipe } from '@shared/assistente/acesso';
import { AGRUPAMENTOS, INDICADORES, type Agrupamento, type Pedido } from '@shared/assistente/pedido';
import { CHAVES_PERMISSAO, type ChavePermissao, type PermissoesUsuario } from '@shared/permissoes';

const pessoa = (papel: 'gestor' | 'profissional', ...chaves: ChavePermissao[]): PermissoesUsuario => ({ isOwner: false, papel, chaves });
const DONA: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };
const GESTORA = pessoa('gestor', 'assistente.usar', 'financeiro.ver', 'comissoes.ver_todas', 'servicos.gerenciar', 'agenda.ver_equipe');
const PROF = pessoa('profissional', 'assistente.usar');
const mes = { chave: 'mes' } as const;
const comparar = (agrupar: Agrupamento): Pedido => ({ tipo: 'comparar', agrupar, periodo: mes });
const resumo: Pedido = { tipo: 'resumo', indicador: 'lucro', periodo: mes };
const simular: Pedido = { tipo: 'simular_comissao', pessoa: 'Bia', percentual: 45, periodo: mes };

describe('acesso do Assistente', () => {
  const indicadores = (u: PermissoesUsuario, pessoa?: string) => Object.fromEntries(INDICADORES.map(indicador =>
    [indicador, alcanceDoPedido(u, { tipo: 'resumo', indicador, periodo: mes, ...(pessoa ? { pessoa } : {}) })]));
  const outros: Pedido[] = [simular, { tipo: 'explicar_lucro', periodo: mes }, { tipo: 'margem_servicos' }];
  const TUDO_LIGADO = (papel: 'gestor' | 'profissional') => pessoa(papel, ...CHAVES_PERMISSAO.filter(c => c !== 'assistente.faturamento_equipe'));

  it('dona vê tudo', () => {
    for (const p of [resumo, ...outros, comparar('profissional'), comparar('pagamento'), { tipo: 'clientes_ausentes' }] as Pedido[]) expect(alcanceDoPedido(DONA, p)).toBe('tudo');
  });
  it('profissional: só os próprios números, mesmo com todas as outras permissões', () => {
    for (const u of [PROF, TUDO_LIGADO('profissional'), pessoa('profissional', ...CHAVES_PERMISSAO)]) {
      expect(AGRUPAMENTOS.map(a => alcanceDoPedido(u, comparar(a)))).toEqual(['negado', 'proprio', 'proprio', 'proprio', 'negado']);
      expect(new Set(Object.values(indicadores(u)))).toEqual(new Set(['negado']));
      expect(indicadores(u, 'Bia')).toMatchObject({ faturamento: 'proprio', comissoes: 'proprio', faltas: 'proprio', lucro: 'negado', despesas: 'negado', taxas: 'negado' });
      for (const p of outros) expect(alcanceDoPedido(u, p)).toBe('negado');
      expect(alcanceDoPedido(u, { tipo: 'clientes_ausentes' })).toBe('proprio');
      expect(veEquipe(u)).toBe(false);
    }
  });
  it('gestora: quantidades, mesmo com o Financeiro e as comissões ligados', () => {
    for (const u of [GESTORA, TUDO_LIGADO('gestor')]) {
      expect(AGRUPAMENTOS.map(a => alcanceDoPedido(u, comparar(a)))).toEqual(['agenda', 'agenda', 'agenda', 'agenda', 'negado']);
      expect(indicadores(u)).toEqual({ geral: 'agenda', atendimentos: 'agenda', faltas: 'agenda', faturamento: 'negado', ticket_medio: 'negado', comissoes: 'negado', lucro: 'negado', despesas: 'negado', taxas: 'negado' });
      expect(indicadores(u, 'Bia')).toMatchObject({ geral: 'agenda', faturamento: 'proprio', comissoes: 'proprio', lucro: 'negado' });
      for (const p of outros) expect(alcanceDoPedido(u, p)).toBe('negado');
      expect(alcanceDoPedido(u, { tipo: 'clientes_ausentes' })).toBe('tudo');
    }
  });
  it('permissão extra abre o faturamento da equipe, e mais nada', () => {
    const u = { ...GESTORA, chaves: [...GESTORA.chaves, 'assistente.faturamento_equipe' as const] };
    expect(indicadores(u)).toMatchObject({ geral: 'faturamento', faturamento: 'faturamento', ticket_medio: 'faturamento', comissoes: 'negado', lucro: 'negado', despesas: 'negado', taxas: 'negado' });
    expect(alcanceDoPedido(u, comparar('profissional'))).toBe('faturamento');
    expect(alcanceDoPedido(u, comparar('pagamento'))).toBe('negado');
    for (const p of outros) expect(alcanceDoPedido(u, p)).toBe('negado');
    // Sem "Ver Financeiro", o Assistente não mostra mais que as telas.
    expect(alcanceDoPedido(pessoa('gestor', 'assistente.usar', 'assistente.faturamento_equipe', 'agenda.ver_equipe'), comparar('profissional'))).toBe('agenda');
  });
  it('gestora sem a agenda da equipe não cita colegas', () => {
    const u = pessoa('gestor', 'assistente.usar', 'financeiro.ver');
    expect(veEquipe(u)).toBe(false);
    expect(alcanceDoPedido(u, { tipo: 'resumo', indicador: 'atendimentos', periodo: mes, pessoa: 'Bia' })).toBe('proprio');
  });
  it('sem "Usar o Assistente", ou sem permissões carregadas, nada abre', () => {
    expect(alcanceDoPedido(pessoa('gestor', 'financeiro.ver'), resumo)).toBe('negado');
    expect(alcanceDoPedido(null, { tipo: 'ajuda', tema: 'agendar' })).toBe('negado');
  });
  it('avisa quando os números são parciais', () => {
    expect(avisosDeAcesso(DONA, true)).toEqual([]);
    expect(avisosDeAcesso(GESTORA, true)).toEqual([]);
    expect(avisosDeAcesso(pessoa('profissional', 'assistente.usar', 'financeiro.ver'), true)).toHaveLength(3);
  });
});
