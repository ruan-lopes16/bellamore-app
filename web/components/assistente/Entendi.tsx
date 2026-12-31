'use client';

/** O que o app entendeu da pergunta, sempre à vista. Cada parte troca numa lista, sem usar a IA. */
import { ChevronDown } from 'lucide-react';
import { AGRUPAMENTOS, INDICADORES, METODOS, type Agrupamento, type Indicador, type MetodoPedido, type Pedido, type PeriodoPedido } from '@shared/assistente/pedido';
import { alcanceDoPedido, EU, perfilDoAssistente } from '@shared/assistente/acesso';
import { acharPessoas } from '@shared/assistente/calculos';
import { nomeDoPeriodo } from '@shared/assistente/conferir';
import { INDICADOR, METODO, POR } from '@shared/assistente/textos';
import { hojeBRT } from '@shared/periodos';
import { useAssistente, type Mensagem } from './AssistenteProvider';

const TODOS = '';
/** Números que só existem para o estúdio inteiro. */
const DO_ESTUDIO: readonly Indicador[] = ['lucro', 'despesas', 'taxas'];

const PERIODOS = [
  ['hoje', 'Hoje'], ['semana', 'Esta semana'], ['mes', 'Este mês'], ['mes_anterior', 'Mês passado'],
  ['trimestre', '3 meses'], ['semestre', '6 meses'], ['ano', 'Este ano'],
] as const;

function Parte({ rotulo, valor, texto, itens, mudar }: {
  rotulo: string; valor: string; texto: string; itens: (readonly [string, string])[]; mudar: (v: string) => void;
}) {
  if (itens.length < 2) return <b>{texto}</b>;
  return (
    <label>
      <span aria-hidden>{texto}</span><ChevronDown size={14} aria-hidden />
      <select aria-label={rotulo} value={valor} onChange={e => mudar(e.target.value)}>
        {itens.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}
      </select>
    </label>
  );
}

export function Entendi({ m }: { m: Mensagem }) {
  const { catalogo, mudar, usuario } = useAssistente();
  const p = m.pedido;
  if (!p || p.tipo === 'fora' || p.tipo === 'ajuda' || p.tipo === 'clientes_ausentes') return null;
  const ir = (novo: Pedido, pessoaId = m.pessoaId) => mudar(m.id, novo, pessoaId);

  const citada = 'pessoa' in p ? p.pessoa : undefined;
  const nome = citada === EU ? catalogo?.eu ?? catalogo?.propria ?? 'você' : citada;
  const equipe = catalogo && catalogo.propria === undefined ? catalogo.equipe : [];
  const achadas = nome ? equipe.filter(x => (m.pessoaId ? x.id === m.pessoaId : acharPessoas(nome, equipe).includes(x))) : [];
  const atual = achadas.length === 1 ? achadas[0] : undefined;
  const cabePessoa = p.tipo === 'resumo' || p.tipo === 'simular_comissao' || (p.tipo === 'comparar' && p.agrupar !== 'profissional' && p.agrupar !== 'pagamento');
  // Só entra na lista o que a pessoa pode ver no Assistente dela.
  const cabe = (novo: Pedido, quem = atual?.nome) => {
    const alcance = alcanceDoPedido(usuario, novo);
    return alcance !== 'negado' && (alcance !== 'proprio' || catalogo?.propria !== undefined || !catalogo || quem === catalogo.eu);
  };
  const pessoas = equipe.filter(x => x === atual || (x.ativo && cabe({ ...p, pessoa: x.nome } as Pedido, x.nome))).map(x => [x.id, x.nome] as const);
  const cabeTodos = cabe({ ...p, pessoa: undefined } as Pedido);
  function trocarPessoa(id: string) {
    if (p!.tipo !== 'resumo' && p!.tipo !== 'comparar' && p!.tipo !== 'simular_comissao') return;
    const escolhida = equipe.find(x => x.id === id);
    if (escolhida) return mudar(m.id, { ...p!, pessoa: escolhida.nome } as Pedido, escolhida.id);
    mudar(m.id, { ...p, pessoa: undefined } as Pedido);
  }

  const soQuantidade = m.resposta?.estado === 'pronto' && m.resposta.relatorio.tipo === 'comparar' && m.resposta.relatorio.emQuantidade;
  const servico = 'servico' in p ? p.servico : undefined;
  const cabeServico = p.tipo === 'margem_servicos' || (p.tipo === 'comparar' && p.agrupar !== 'pagamento');
  const servicos = catalogo?.servicos ?? [];
  const trocarServico = (v: string) => {
    ir({ ...p, servico: v || undefined } as Pedido);
  };

  // Pagamento é da comanda inteira; ranking por profissional não combina com uma pessoa só.
  const grupos = AGRUPAMENTOS.filter(g => p.tipo === 'comparar' && cabe({ ...p, agrupar: g }) && !(!!nome && (g === 'profissional' || g === 'pagamento')) && !(servico && g === 'pagamento'));

  return (
    <div className="as-entendi" role="group" aria-label="O que entendi">
      <span>Entendi:</span>
      {p.tipo === 'resumo' && (
        <Parte rotulo="Trocar o número" valor={p.indicador} texto={INDICADOR[p.indicador]}
          itens={INDICADORES.filter(i => i === p.indicador || (cabe({ ...p, indicador: i }) && !(nome && DO_ESTUDIO.includes(i)))).map(i => [i, INDICADOR[i]] as const)}
          mudar={v => ir({ ...p, indicador: v as Indicador })} />
      )}
      {p.tipo === 'comparar' && p.agrupar !== 'pagamento' && <b>{soQuantidade ? 'Atendimentos' : 'Faturamento'}</b>}
      {p.tipo === 'comparar' && p.agrupar === 'pagamento' && (
        <Parte rotulo="Trocar a forma de pagamento" valor={p.metodo ?? TODOS} texto={p.metodo ? `Recebido em ${METODO[p.metodo]}` : 'Recebido'}
          itens={[[TODOS, 'Todas as formas de pagamento'], ...METODOS.map(x => [x, `Recebido em ${METODO[x]}`] as const)]}
          mudar={v => ir({ tipo: 'comparar', agrupar: 'pagamento', periodo: p.periodo, ...(v ? { metodo: v as MetodoPedido } : {}) })} />
      )}
      {p.tipo === 'explicar_lucro' && <b>Por que o lucro mudou</b>}
      {p.tipo === 'simular_comissao' && <b>Simular comissão</b>}
      {p.tipo === 'margem_servicos' && <b>O que sobra</b>}
      {cabeServico && (
        <Parte rotulo="Trocar o serviço" valor={servico ?? TODOS} texto={servico ?? 'todos os serviços'}
          itens={servicos.length ? [[TODOS, 'Todos os serviços'], ...(servico && !servicos.includes(servico) ? [[servico, servico] as const] : []), ...servicos.map(s => [s, s] as const)] : []}
          mudar={trocarServico} />
      )}
      {cabePessoa && catalogo?.propria !== undefined && <b>só os seus</b>}
      {cabePessoa && catalogo?.propria === undefined && (
        <Parte rotulo="Trocar a pessoa" valor={atual?.id ?? TODOS} texto={atual?.nome ?? nome ?? (perfilDoAssistente(usuario) === 'dona' ? 'estúdio todo' : 'equipe toda')}
          itens={p.tipo === 'simular_comissao' ? pessoas : pessoas.length ? [...(cabeTodos ? [[TODOS, perfilDoAssistente(usuario) === 'dona' ? 'Estúdio todo' : 'Equipe toda'] as const] : []), ...pessoas] : []}
          mudar={trocarPessoa} />
      )}
      {'periodo' in p && (
        <Parte rotulo="Trocar o período" valor={p.periodo.chave} texto={nomeDoPeriodo(p.periodo, hojeBRT())}
          itens={[...(p.periodo.chave === 'custom' ? [['custom', nomeDoPeriodo(p.periodo, hojeBRT())] as const] : []), ...PERIODOS]}
          mudar={v => ir({ ...p, periodo: { chave: v } as PeriodoPedido } as Pedido)} />
      )}
      {p.tipo === 'comparar' && !p.metodo && grupos.length > 1 && (
        <Parte rotulo="Trocar o agrupamento" valor={p.agrupar} texto={POR[p.agrupar]} itens={grupos.map(g => [g, POR[g]] as const)}
          mudar={v => ir({ ...p, agrupar: v as Agrupamento })} />
      )}
    </div>
  );
}
