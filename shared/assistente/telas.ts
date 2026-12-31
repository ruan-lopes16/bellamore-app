/** Perguntas prontas para a tela em que a pessoa está. Já trazem o pedido: não usam a IA. */
import { pode, type PermissoesUsuario } from '../permissoes';
import { alcanceDoPedido, type PerfilAssistente } from './acesso';
import { sugestoesPara, type Sugestao } from './relatorios';
import { AJUDA } from './textos';
import type { PeriodoPedido, TemaAjuda } from './pedido';

/** Como cada Assistente se apresenta: diz de saída sobre o que dá para perguntar. */
export const APRESENTACAO: Record<PerfilAssistente, { apoio: string; grupo: string; campo: string }> = {
  dona: { apoio: 'Pergunte com as suas palavras. As contas são as mesmas das outras telas.', grupo: 'Entender os números', campo: 'Pergunte sobre o estúdio' },
  gestora: { apoio: 'Pergunte sobre a agenda, os atendimentos e as clientes.', grupo: 'Agenda e equipe', campo: 'Pergunte sobre a agenda' },
  profissional: { apoio: 'Pergunte sobre os seus atendimentos, a sua comissão e as suas clientes.', grupo: 'Os seus números', campo: 'Pergunte sobre os seus números' },
};

const MES: PeriodoPedido = { chave: 'mes' };
const ajuda = (texto: string, tema: TemaAjuda): Sugestao => ({ texto, pedido: { tipo: 'ajuda', tema } });
const LUCRO: Sugestao = { texto: 'Por que o lucro mudou?', pedido: { tipo: 'explicar_lucro', periodo: MES } };
const EQUIPE: Sugestao = { texto: 'Compare o faturamento por profissional', pedido: { tipo: 'comparar', agrupar: 'profissional', periodo: MES } };
const VOLTAR: Sugestao = { texto: 'Quem posso chamar de volta?', pedido: { tipo: 'clientes_ausentes' } };
const MARGEM: Sugestao = { texto: 'Quais serviços rendem menos por hora?', pedido: { tipo: 'margem_servicos' } };

const POR_TELA: Record<string, Sugestao[]> = {
  agenda: [ajuda('Como marco um horário?', 'agendar'), ajuda('Como bloqueio um horário?', 'bloquear_horario'), VOLTAR],
  comanda: [ajuda('Como reabro uma comanda?', 'reabrir_comanda'), ajuda('Como fecho uma comanda?', 'fechar_comanda')],
  clientes: [VOLTAR, ajuda('Como cadastro uma cliente?', 'cadastrar_cliente'), ajuda('Como adiciono saldo para uma cliente?', 'saldo_cliente')],
  financeiro: [LUCRO, { texto: 'Compare o recebido por forma de pagamento', pedido: { tipo: 'comparar', agrupar: 'pagamento', periodo: MES } }],
  relatorios: [EQUIPE, { texto: 'Compare o faturamento por dia da semana', pedido: { tipo: 'comparar', agrupar: 'dia_semana', periodo: MES } }],
  comissoes: [EQUIPE, ajuda('Como pago uma comissão?', 'pagar_comissao')],
  servicos: [MARGEM, ajuda('Como vendo um pacote?', 'vender_pacote')],
  pacotes: [ajuda('Como vendo um pacote?', 'vender_pacote'), MARGEM],
  estoque: [ajuda('Como registro uma compra?', 'comprar_estoque')],
  equipe: [EQUIPE, ajuda('Como convido alguém para a equipe?', 'convidar_equipe')],
};

const liberada = (u: PermissoesUsuario, { pedido }: Sugestao): boolean => {
  const alcance = alcanceDoPedido(u, pedido);
  // As ideias de comparação daqui falam em faturamento: não servem para quem vê só quantidades.
  if (alcance === 'negado' || (alcance === 'agenda' && pedido.tipo === 'comparar')) return false;
  if (pedido.tipo !== 'ajuda' || pedido.tema === 'outro') return true;
  const exige = AJUDA[pedido.tema].exige;
  return !exige || pode(u, exige);
};

/** Até 3 ideias: primeiro as da tela, depois as gerais. `caminho` é o endereço, como '/clientes/123'. */
export function sugestoesDaTela(caminho: string, u: PermissoesUsuario): Sugestao[] {
  const daTela = (POR_TELA[caminho.split('/')[1]] ?? []).filter(s => liberada(u, s));
  const gerais = sugestoesPara(u).filter(s => !daTela.some(d => d.texto === s.texto));
  return [...daTela, ...gerais].slice(0, 3);
}

/** Dúvidas de uso mostradas na tela do Assistente. */
export const duvidasDeUso = (u: PermissoesUsuario): Sugestao[] => [
  POR_TELA.agenda[0], POR_TELA.comanda[0], POR_TELA.estoque[0], POR_TELA.clientes[1],
].filter(s => liberada(u, s)).slice(0, 3);
