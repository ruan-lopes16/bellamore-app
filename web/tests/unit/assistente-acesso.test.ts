import { describe, expect, it } from 'vitest';
import { alcanceDoPedido, avisosDeAcesso } from '@shared/assistente/acesso';
import type { Agrupamento, Pedido } from '@shared/assistente/pedido';
import type { ChavePermissao, PermissoesUsuario } from '@shared/permissoes';

const pessoa = (papel: 'gestor' | 'profissional', ...chaves: ChavePermissao[]): PermissoesUsuario => ({ isOwner: false, papel, chaves });
const DONA: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };
const GESTORA = pessoa('gestor', 'assistente.usar', 'financeiro.ver', 'comissoes.ver_todas', 'servicos.gerenciar', 'agenda.ver_equipe');
const PROF = pessoa('profissional', 'assistente.usar');
const mes = { chave: 'mes' } as const;
const comparar = (agrupar: Agrupamento): Pedido => ({ tipo: 'comparar', agrupar, periodo: mes });
const resumo: Pedido = { tipo: 'resumo', indicador: 'lucro', periodo: mes };
const simular: Pedido = { tipo: 'simular_comissao', pessoa: 'Bia', percentual: 45, periodo: mes };

describe('acesso do Assistente', () => {
  it('dona e gestora padrão veem todos os tipos', () => {
    for (const u of [DONA, GESTORA]) {
      for (const p of [resumo, simular, comparar('profissional'), comparar('pagamento'), { tipo: 'margem_servicos' }, { tipo: 'clientes_ausentes' }] as Pedido[]) {
        expect(alcanceDoPedido(u, p)).toBe('tudo');
      }
    }
  });
  it('profissional vê só os próprios atendimentos, por serviço, cliente ou dia', () => {
    expect((['servico', 'cliente', 'dia_semana', 'profissional', 'pagamento'] as const).map(a => alcanceDoPedido(PROF, comparar(a))))
      .toEqual(['proprio', 'proprio', 'proprio', 'negado', 'negado']);
    for (const p of [resumo, simular, { tipo: 'explicar_lucro', periodo: mes }, { tipo: 'margem_servicos' }] as Pedido[]) expect(alcanceDoPedido(PROF, p)).toBe('negado');
    expect(alcanceDoPedido(PROF, { tipo: 'clientes_ausentes' })).toBe('tudo');
  });
  it('resumo de uma pessoa: sem o Financeiro, só o próprio', () => {
    expect(alcanceDoPedido(DONA, { ...resumo, pessoa: 'Bia' } as Pedido)).toBe('tudo');
    expect(alcanceDoPedido(PROF, { ...resumo, pessoa: 'Bia' } as Pedido)).toBe('proprio');
  });
  it('exige todas as permissões do tipo', () => {
    expect(alcanceDoPedido(pessoa('gestor', 'assistente.usar', 'financeiro.ver'), simular)).toBe('negado');
    expect(alcanceDoPedido(pessoa('gestor', 'assistente.usar', 'financeiro.ver', 'comissoes.ver_todas'), { tipo: 'margem_servicos' })).toBe('negado');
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
