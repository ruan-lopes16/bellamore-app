'use client';

/**
 * @file observacoes/ObservacoesDaCliente.tsx
 * Aba "Observações" da ficha: uma observação por procedimento, com o que mudou em cada uma.
 */
import { useState } from 'react';
import { ChevronDown, History, NotebookPen, Pencil, Plus } from 'lucide-react';
import { MenuSuspenso, type ItemMenu } from '@/components/MenuSuspenso';
import { usePermissoes } from '@/components/PermissoesProvider';
import { Sk } from '@/components/Skeleton';
import { Vazio } from '@/components/Vazio';
import { normalizarBusca, compararNome } from '@shared/busca';
import { resolverCategoriaServico } from '@shared/categorias';
import {
  camposDaObservacao, ddmm, observacoesDaCliente, prazoVenceu, servicoDaObservacao,
  type ObservacaoCliente, type ServicoObs,
} from '@shared/observacoes';
import { chaveDiaBRT, hojeBRT } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { pontoNoTema } from '@/lib/cores';
import { useEditorObservacao } from './EditorObservacao';
import { CorpoDaObservacao, type ClienteObs } from './LeituraObservacao';
import { useHistoricoObs, useObservacoes } from './useObservacoes';

/** Quantas observações a cliente tem, para o título da aba. `null` esconde a aba (sem a 115). */
export function useContagemObs(clienteId: string | undefined): number | null {
  const o = useObservacoes([clienteId]);
  if (!clienteId || !o.disponivel) return null;
  return observacoesDaCliente({ clienteId, todos: o.servicos, modelos: o.modelos, observacoes: o.fichas }).length;
}

export function ObservacoesDaCliente({ cliente, feitos = [], proximo }: {
  cliente: ClienteObs;
  /** Nomes dos serviços que ela já fez: vêm primeiro ao criar uma nova. */
  feitos?: string[];
  /** Serviços do próximo horário: a observação dele já começa aberta. */
  proximo?: string[];
}) {
  const { pode } = usePermissoes();
  const obs = useObservacoes([cliente.id]);
  const { editar, editor } = useEditorObservacao();
  const [aberta, setAberta] = useState<string | null | undefined>();
  const [historico, setHistorico] = useState<string | null>(null);

  if (obs.erro) {
    return <div className="fic-aba"><p role="alert" className="obs-erro">{obs.erro}</p><button type="button" className="cmd-botao pequeno" onClick={obs.recarregar}>Tentar de novo</button></div>;
  }
  if (obs.carregando) {
    return <div className="fic-aba" role="status" aria-label="Carregando as observações">{[1, 2].map(i => <Sk key={i} className="h-14 w-full mb-3" />)}</div>;
  }

  const lista = observacoesDaCliente({ clienteId: cliente.id, todos: obs.servicos, modelos: obs.modelos, observacoes: obs.fichas });
  const podeAnotar = pode('clientes.editar');
  const doProximo = lista.find(i => i.feitos.some(f => proximo?.includes(f.nome)));
  const atual = aberta === undefined ? (doProximo ?? lista[0])?.servico.id : aberta;
  const cor = (s: ServicoObs) => pontoNoTema(s.personalizada?.cor ?? resolverCategoriaServico(s.categoria, null, []).cor);

  const jaFez = new Set(feitos.map(normalizarBusca));
  const fez = (s: ServicoObs) => jaFez.has(normalizarBusca(s.nome));
  const semObs: ItemMenu[] = obs.servicos
    .filter(s => s.ativo && servicoDaObservacao(obs.modelos, s.id) === s.id && !lista.some(i => i.servico.id === s.id))
    .sort((a, b) => Number(fez(b)) - Number(fez(a)) || compararNome(a.nome, b.nome))
    .map(s => ({
      chave: s.id, rotulo: s.nome, valor: fez(s) ? 'já fez' : undefined,
      aoEscolher: () => {
        const gravada = obs.fichas.find(f => f.servico_id === s.id) ?? null;
        setAberta(s.id);
        editar({ cliente, item: { servico: s, feitos: [s], campos: camposDaObservacao(obs.modelos, s, gravada?.valores), observacao: gravada } });
      },
    }));
  const nova = (texto: string, cheio: boolean) => podeAnotar && semObs.length > 0 && (
    <MenuSuspenso rotulo="De qual serviço?" itens={semObs} className={`cmd-botao${cheio ? ' cheio' : ''}`}><Plus size={17} />{texto}</MenuSuspenso>
  );

  if (!lista.length) {
    return (
      <>
        <Vazio icone={NotebookPen} titulo={`Nada anotado para ${primeiroNome(cliente.nome)}`} acao={nova('Nova observação', true)}>
          Cada procedimento tem a sua observação. Ela volta no aviso antes de todo horário.
        </Vazio>
        {editor}
      </>
    );
  }
  return (
    <>
      <ul className="obs-lista">
        {lista.map(item => {
          const o = item.observacao!;
          const s = item.servico;
          const aberto = atual === s.id;
          const outros = item.feitos.filter(f => f.id !== s.id).map(f => f.nome.toLowerCase());
          const venceu = o.andamento.some(x => prazoVenceu(x, hojeBRT()));
          return (
            <li key={s.id}>
              <button type="button" className="obs-lista-topo" aria-expanded={aberto} onClick={() => { setAberta(aberto ? null : s.id); setHistorico(null); }}>
                <i style={{ background: cor(s) }} />
                <span><b>{s.nome}</b><small>{outros.length > 0 && `Vale também para ${outros.join(' e ')}. `}Atualizada em {ddmm(chaveDiaBRT(o.atualizado_em))}{o.autor && ` por ${primeiroNome(o.autor)}`}</small></span>
                {o.andamento.length > 0 && <span className={`pc-selo ${venceu ? 'rosa' : 'ambar'}`}>{venceu ? 'Prazo venceu' : `${o.andamento.length} em andamento`}</span>}
                <ChevronDown size={18} aria-hidden />
              </button>
              {aberto && (
                <div className="obs-lista-corpo">
                  <CorpoDaObservacao item={item} clienteId={cliente.id} />
                  <div className="obs-lista-acoes">
                    {podeAnotar && <button type="button" className="cmd-botao pequeno" aria-haspopup="dialog" onClick={() => editar({ cliente, item })}><Pencil size={15} />Editar</button>}
                    <button type="button" className="cmd-botao pequeno" aria-expanded={historico === o.id} onClick={() => setHistorico(historico === o.id ? null : o.id)}><History size={15} />O que mudou</button>
                  </div>
                  {historico === o.id && <OQueMudou observacao={o} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {podeAnotar && semObs.length > 0 && <div className="obs-lista-pe">{nova('Observação de outro serviço', false)}</div>}
      {editor}
    </>
  );
}

function OQueMudou({ observacao }: { observacao: ObservacaoCliente }) {
  const { itens, erro, recarregar } = useHistoricoObs(observacao.id, observacao.atualizado_em);
  if (erro) return <p role="alert" className="obs-erro">{erro} <button type="button" className="underline" onClick={recarregar}>Tentar de novo</button></p>;
  if (!itens) return <Sk className="h-12 w-full" />;
  return (
    <ol className="obs-historico">
      {itens.map(h => (
        <li key={h.id}>
          <b>{ddmm(h.dia)}{h.autor && `, ${primeiroNome(h.autor)}`}</b>
          {h.mudancas.map(([nome, de, para], i) => <p key={i}>{nome}{(de || para) && ': '}{de && <><s>{de}</s> </>}{para}</p>)}
        </li>
      ))}
    </ol>
  );
}
