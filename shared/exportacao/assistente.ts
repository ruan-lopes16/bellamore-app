/** Excel e PDF das respostas do Assistente: a mesma tabela da tela, com as observações no fim. */
import { formatarMoeda } from '../moeda';
import { chaveDiaBRT } from '../periodos';
import type { Relatorio } from '../assistente/relatorios';
import { porcento } from '../assistente/frase';
import { dataBR, nomeArquivoSeguro, type DefinicaoExportacao } from './tipos';

export type LinhaAssistente = (string | number)[];
export type ExportacaoAssistente = { definicao: DefinicaoExportacao<LinhaAssistente>; linhas: LinhaAssistente[] };

/** Cada coluna é [cabeçalho, largura no Excel]. */
function tabela(r: Relatorio): { colunas: [string, number][]; linhas: LinhaAssistente[] } {
  switch (r.tipo) {
    case 'resumo': {
      const texto = (v: number | null, formato: 'moeda' | 'numero') => (v === null ? '' : formato === 'moeda' ? formatarMoeda(v) : v);
      const compara = r.linhas.some(l => l.anterior !== null);
      return {
        colunas: compara ? [['Indicador', 24], ['Agora', 16], ['Antes', 16]] : [['Indicador', 24], ['Valor', 16]],
        linhas: r.linhas.map(l => [l.rotulo, texto(l.valor, l.formato), ...(compara ? [texto(l.anterior, l.formato)] : [])]),
      };
    }
    case 'comparar': if (r.emQuantidade) return {
      colunas: [['Nome', 30], ['Atendimentos', 14], ['Parte do total', 14]],
      linhas: [...r.comparacao.itens.map(i => [i.nome, i.quantidade, porcento(i.participacao)]), ['Total', r.comparacao.total, '']],
    };
    return {
      colunas: [['Nome', 30], ['Quantidade', 12], ['Total', 16], ['Média', 16], ['Parte do total', 14]],
      linhas: [
        ...r.comparacao.itens.map(i => [i.nome, i.quantidade, formatarMoeda(i.valor), i.media === null ? '' : formatarMoeda(i.media), porcento(i.participacao)]),
        ['Total', '', formatarMoeda(r.comparacao.total), '', ''],
      ],
    };
    case 'explicar_lucro': return {
      colunas: [['O que mudou', 32], ['Efeito no lucro', 18]],
      linhas: [
        ['Lucro antes', formatarMoeda(r.lucroAnterior)],
        ...r.partes.map(p => [p.rotulo, formatarMoeda(p.valor)]),
        ['Lucro agora', formatarMoeda(r.lucroAtual)],
      ],
    };
    case 'simular_comissao': return {
      colunas: [['', 24], ['Hoje', 16], [`Com ${porcento(r.simulacao.percentual)}`, 16]],
      linhas: [
        ['Comissão', formatarMoeda(r.simulacao.comissaoAtual), formatarMoeda(r.simulacao.comissaoNova)],
        ['Lucro do estúdio', formatarMoeda(r.simulacao.lucroAtual), formatarMoeda(r.simulacao.lucroNovo)],
      ],
    };
    case 'margem_servicos': return {
      colunas: [['Serviço', 30], ['Preço', 14], ['Material', 14], ['Comissão', 14], ['Sobra', 14], ['Minutos', 10], ['Sobra por hora', 16]],
      linhas: r.itens.map(i => [i.nome, formatarMoeda(i.preco), formatarMoeda(i.material), formatarMoeda(i.comissao), formatarMoeda(i.sobra), i.minutos, formatarMoeda(i.porHora)]),
    };
    case 'clientes_ausentes': return {
      colunas: [['Cliente', 30], ['Última visita', 14], ['Dias sem visita', 16]],
      linhas: r.clientes.map(c => [c.nome, dataBR(chaveDiaBRT(c.ultimaVisita)), c.diasSemVisita]),
    };
  }
}

export function exportacaoDoRelatorio(r: Relatorio): ExportacaoAssistente {
  const { colunas, linhas } = tabela(r);
  return {
    definicao: {
      arquivo: nomeArquivoSeguro(`assistente-${r.titulo}`), titulo: r.titulo,
      colunas: colunas.map(([cabecalho, largura], i) => ({ cabecalho, largura, valor: l => l[i] })),
    },
    linhas: [...linhas, ...[...r.notas, r.fonte].map(n => [`Observação: ${n}`])],
  };
}
