import { describe, expect, it } from 'vitest';
import { duvidasDeUso, sugestoesDaTela } from '@shared/assistente/telas';
import { exportacaoDoRelatorio } from '@shared/exportacao/assistente';
import { linhasParaCelulas } from '@shared/exportacao/tipos';
import type { Relatorio } from '@shared/assistente/relatorios';
import { CATALOGO_PERMISSOES, type ChavePermissao, type PermissoesUsuario } from '@shared/permissoes';

const dona: PermissoesUsuario = { isOwner: true, papel: null, chaves: CATALOGO_PERMISSOES.map(p => p.chave) };
const profissional = (...chaves: ChavePermissao[]): PermissoesUsuario => ({ isOwner: false, papel: 'profissional', chaves });
const textos = (rota: string, u: PermissoesUsuario) => sugestoesDaTela(rota, u).map(s => s.texto);

describe('ideias para a tela aberta', () => {
  it('começa pelas da tela e completa com as gerais, sem repetir', () => {
    expect(textos('/financeiro', dona)).toEqual(['Por que o lucro mudou?', 'Compare o recebido por forma de pagamento', 'Como está o estúdio neste mês?']);
    expect(textos('/clientes/123', dona)[0]).toBe('Quem posso chamar de volta?');
    expect(new Set(textos('/clientes', dona)).size).toBe(3);
  });
  it('tela sem ideias próprias mostra as gerais', () => expect(textos('/notificacoes', dona)).toHaveLength(3));
  it('não oferece o que o acesso não inclui', () => {
    const u = profissional('assistente.usar');
    expect(textos('/financeiro', u).join()).not.toMatch(/lucro|recebido|profissional/);
    expect(textos('/estoque', u)).not.toContain('Como registro uma compra?');
    expect(textos('/estoque', profissional('assistente.usar', 'estoque.acessar'))).toContain('Como registro uma compra?');
    expect(duvidasDeUso(u).map(s => s.texto)).toEqual(['Como marco um horário?']);
  });
});

const base = { titulo: 'Faturamento por profissional em dezembro', texto: [], notas: ['Faltou um dado.'], fonte: 'De onde veio.' };
const celulas = (r: Relatorio) => { const { definicao, linhas } = exportacaoDoRelatorio(r); return { cab: definicao.colunas.map(c => c.cabecalho), linhas: linhasParaCelulas(definicao, linhas), definicao }; };

describe('Excel e PDF da resposta', () => {
  it('leva a tabela inteira, o total e as observações', () => {
    const c = celulas({ ...base, tipo: 'comparar', proprio: false, comparacao: { total: 150, itens: [
      { chave: 'a', nome: 'Ana', valor: 150, quantidade: 3, media: 75, participacao: 100 },
      { chave: 'b', nome: 'Bia', valor: 0, quantidade: 1, media: null, participacao: 0 },
    ] } });
    expect(c.definicao.arquivo).toBe('assistente-faturamento-por-profissional-em-dezembro');
    expect(c.cab).toEqual(['Nome', 'Quantidade', 'Total', 'Média', 'Parte do total']);
    expect(c.linhas[0].map(x => String(x).replace(/\u00a0/g, ' '))).toEqual(['Ana', '3', 'R$ 150,00', 'R$ 75,00', '100%']);
    expect(c.linhas[1][3]).toBe('');
    expect(c.linhas[2][0]).toBe('Total');
    expect(c.linhas.slice(3).map(l => l[0])).toEqual(['Observação: Faltou um dado.', 'Observação: De onde veio.']);
  });
  it('sem comparação, não há coluna "Antes"', () => {
    const c = celulas({ ...base, tipo: 'resumo', indicador: 'faltas', mudanca: null, linhas: [{ id: 'faltas', rotulo: 'Faltas', formato: 'numero', valor: 2, anterior: null }] });
    expect(c.linhas[0]).toEqual(['Faltas', 2]);
    expect(c.cab).not.toContain('Antes');
  });
  it('lucro sai com antes, partes e agora', () => {
    const c = celulas({ ...base, tipo: 'explicar_lucro', lucroAnterior: 10, lucroAtual: 15, partes: [{ rotulo: 'Comissões', valor: 5 }] });
    expect(c.linhas.slice(0, 3).map(l => l[0])).toEqual(['Lucro antes', 'Comissões', 'Lucro agora']);
  });
  it('clientes saem com o dia de Brasília', () => {
    const c = celulas({ ...base, tipo: 'clientes_ausentes', clientes: [{ clienteId: '1', nome: 'Carla', ultimaVisita: '2026-10-02T01:00:00Z', diasSemVisita: 90 }] });
    expect(c.linhas[0]).toEqual(['Carla', '01/10/2026', 90]);
  });
});
