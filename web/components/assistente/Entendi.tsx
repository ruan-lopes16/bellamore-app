'use client';

/** O que o app entendeu da pergunta, sempre à vista. Cada parte troca numa lista, sem usar a IA. */
import { ChevronDown } from 'lucide-react';
import { INDICADORES, METODOS, type Indicador, type MetodoPedido, type Pedido } from '@shared/assistente/pedido';
import { acharPessoas } from '@shared/assistente/calculos';
import { nomeDoPeriodo } from '@shared/assistente/conferir';
import { INDICADOR, METODO } from '@shared/assistente/textos';
import { hojeBRT } from '@shared/periodos';
import { useAssistente, type Mensagem } from './AssistenteProvider';

const TODOS = '';
/** Números que só existem para o estúdio inteiro. */
const DO_ESTUDIO: readonly Indicador[] = ['lucro', 'despesas', 'taxas'];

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
  const { catalogo, mudar } = useAssistente();
  const p = m.pedido;
  if (!p || p.tipo === 'fora' || p.tipo === 'ajuda' || p.tipo === 'clientes_ausentes') return null;
  const ir = (novo: Pedido, pessoaId = m.pessoaId) => mudar(m.id, novo, pessoaId);

  const nome = 'pessoa' in p ? p.pessoa : undefined;
  const equipe = catalogo && catalogo.propria === undefined ? catalogo.equipe : [];
  const achadas = nome ? equipe.filter(x => (m.pessoaId ? x.id === m.pessoaId : acharPessoas(nome, equipe).includes(x))) : [];
  const atual = achadas.length === 1 ? achadas[0] : undefined;
  const cabePessoa = p.tipo === 'resumo' || p.tipo === 'simular_comissao' || (p.tipo === 'comparar' && p.agrupar !== 'profissional' && p.agrupar !== 'pagamento');
  const pessoas = equipe.filter(x => x.ativo || x === atual).map(x => [x.id, x.nome] as const);
  function trocarPessoa(id: string) {
    if (p!.tipo !== 'resumo' && p!.tipo !== 'comparar' && p!.tipo !== 'simular_comissao') return;
    const escolhida = equipe.find(x => x.id === id);
    if (escolhida) return mudar(m.id, { ...p!, pessoa: escolhida.nome } as Pedido, escolhida.id);
    mudar(m.id, { ...p, pessoa: undefined } as Pedido);
  }

  const servico = 'servico' in p ? p.servico : undefined;
  const cabeServico = p.tipo === 'margem_servicos' || (p.tipo === 'comparar' && p.agrupar !== 'pagamento');
  const servicos = catalogo?.servicos ?? [];
  const trocarServico = (v: string) => {
    ir({ ...p, servico: v || undefined } as Pedido);
  };

  return (
    <div className="as-entendi" role="group" aria-label="O que entendi">
      <span>Entendi:</span>
      {p.tipo === 'resumo' && (
        <Parte rotulo="Trocar o número" valor={p.indicador} texto={INDICADOR[p.indicador]}
          itens={INDICADORES.filter(i => !nome || i === p.indicador || !DO_ESTUDIO.includes(i)).map(i => [i, INDICADOR[i]] as const)}
          mudar={v => ir({ ...p, indicador: v as Indicador })} />
      )}
      {p.tipo === 'comparar' && p.agrupar !== 'pagamento' && <b>Faturamento</b>}
      {p.tipo === 'comparar' && p.agrupar === 'pagamento' && (
        <Parte rotulo="Trocar a forma de pagamento" valor={p.metodo ?? TODOS} texto={p.metodo ? `Recebido em ${METODO[p.metodo]}` : 'Todas as formas de pagamento'}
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
        <Parte rotulo="Trocar a pessoa" valor={atual?.id ?? TODOS} texto={atual?.nome ?? nome ?? 'estúdio todo'}
          itens={p.tipo === 'simular_comissao' ? pessoas : pessoas.length ? [[TODOS, 'Estúdio todo'], ...pessoas] : []}
          mudar={trocarPessoa} />
      )}
      {'periodo' in p && <b>{nomeDoPeriodo(p.periodo, hojeBRT())}</b>}
    </div>
  );
}
