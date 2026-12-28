/**
 * @file observacoes/ObservacoesDaCliente.tsx
 * Aba "Observações" da ficha no app: uma observação por procedimento, com o que mudou em cada uma.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ChevronDown, ChevronUp, History, NotebookPen, Pencil, Plus } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { Sk } from '@/components/Esqueleto';
import { usePermissoes } from '@/lib/permissions';
import { useTema } from '@/lib/tema';
import { compararNome, normalizarBusca } from '@shared/busca';
import { resolverCategoriaServico } from '@shared/categorias';
import {
  camposDaObservacao, ddmm, observacoesDaCliente, prazoVenceu, servicoDaObservacao,
  type ObservacaoCliente, type ServicoObs,
} from '@shared/observacoes';
import { chaveDiaBRT, hojeBRT } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { useEditorObservacao } from './EditorObservacao';
import { CorpoDaObservacao, type ClienteObs } from './LeituraObservacao';
import { Botao, Erro, F, ListaEmFolha } from '@/components/Pecas';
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
  const { C } = useTema();
  const { pode } = usePermissoes();
  const obs = useObservacoes([cliente.id]);
  const { editar, editor, salvo } = useEditorObservacao();
  const [aberta, setAberta] = useState<string | null | undefined>();
  const [historico, setHistorico] = useState<string | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const cartao = { borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, overflow: 'hidden' } as const;

  if (obs.erro) return <View style={{ ...cartao, padding: 16 }}><Erro texto={obs.erro} aoTentar={obs.recarregar} /></View>;
  if (obs.carregando) return <View style={{ ...cartao, padding: 16, gap: 12 }} accessibilityLabel="Carregando as observações"><Sk h={44} r={10} /><Sk h={44} r={10} /></View>;

  const lista = observacoesDaCliente({ clienteId: cliente.id, todos: obs.servicos, modelos: obs.modelos, observacoes: obs.fichas });
  const podeAnotar = pode('clientes.editar');
  const doProximo = lista.find(i => i.feitos.some(f => proximo?.includes(f.nome)));
  const atual = aberta === undefined ? (doProximo ?? lista[0])?.servico.id : aberta;
  const cor = (s: ServicoObs) => s.personalizada?.cor ?? resolverCategoriaServico(s.categoria, null, []).cor;

  const jaFez = new Set(feitos.map(normalizarBusca));
  const fez = (s: ServicoObs) => jaFez.has(normalizarBusca(s.nome));
  const semObs = obs.servicos
    .filter(s => s.ativo && servicoDaObservacao(obs.modelos, s.id) === s.id && !lista.some(i => i.servico.id === s.id))
    .sort((a, b) => Number(fez(b)) - Number(fez(a)) || compararNome(a.nome, b.nome));
  function criar(id: string) {
    const s = semObs.find(x => x.id === id);
    setEscolhendo(false);
    if (!s) return;
    const gravada = obs.fichas.find(f => f.servico_id === s.id) ?? null;
    setAberta(s.id);
    editar({ cliente, item: { servico: s, feitos: [s], campos: camposDaObservacao(obs.modelos, s, gravada?.valores), observacao: gravada } });
  }
  const podeCriar = podeAnotar && semObs.length > 0;
  const fim = (
    <>
      {salvo}
      {editor}
      {escolhendo && <ListaEmFolha titulo="De qual serviço?" aoFechar={() => setEscolhendo(false)} aoEscolher={criar} itens={semObs.map(s => ({ chave: s.id, rotulo: s.nome, valor: fez(s) ? 'já fez' : undefined }))} />}
    </>
  );

  if (!lista.length) {
    return (
      <View style={{ gap: 12 }}>
        <View style={{ ...cartao, padding: 26, alignItems: 'center', gap: 10 }}>
          <NotebookPen size={26} color={C.text3} strokeWidth={1.7} />
          <Text style={{ fontFamily: F.forte, fontSize: 15.5, color: C.text, textAlign: 'center' }}>Nada anotado para {primeiroNome(cliente.nome)}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 19, color: C.text3, textAlign: 'center' }}>Cada procedimento tem a sua observação. Ela volta no aviso antes de todo horário.</Text>
          {podeCriar && <Botao texto="Nova observação" icone={Plus} cheio onPress={() => setEscolhendo(true)} />}
        </View>
        {fim}
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={cartao}>
        {lista.map((item, n) => {
          const o = item.observacao!;
          const s = item.servico;
          const aberto = atual === s.id;
          const Seta = aberto ? ChevronUp : ChevronDown;
          const outros = item.feitos.filter(f => f.id !== s.id).map(f => f.nome.toLowerCase());
          const venceu = o.andamento.some(x => prazoVenceu(x, hojeBRT()));
          return (
            <View key={s.id} style={{ borderTopWidth: n ? 1 : 0, borderTopColor: C.linha }}>
              <Toque onPress={() => { setAberta(aberto ? null : s.id); setHistorico(null); }} accessibilityRole="button" accessibilityState={{ expanded: aberto }}
                style={{ minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16, paddingVertical: 11 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cor(s) }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{s.nome}</Text>
                  <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                    {outros.length > 0 && `Vale também para ${outros.join(' e ')}. `}Atualizada em {ddmm(chaveDiaBRT(o.atualizado_em))}{o.autor && ` por ${primeiroNome(o.autor)}`}
                  </Text>
                  {o.andamento.length > 0 && (
                    <Text style={{ alignSelf: 'flex-start', marginTop: 5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 7, overflow: 'hidden', fontFamily: F.semi, fontSize: 13, color: venceu ? C.rose : C.amberTexto, backgroundColor: venceu ? C.roseSoft : C.amberSoft }}>
                      {venceu ? 'Prazo venceu' : `${o.andamento.length} em andamento`}
                    </Text>
                  )}
                </View>
                <Seta size={18} color={C.text3} />
              </Toque>
              {aberto && (
                <View style={{ gap: 14, paddingHorizontal: 16, paddingBottom: 18 }}>
                  <CorpoDaObservacao item={item} clienteId={cliente.id} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {podeAnotar && <Botao texto="Editar" icone={Pencil} onPress={() => editar({ cliente, item })} />}
                    <Botao texto="O que mudou" icone={History} onPress={() => setHistorico(historico === o.id ? null : o.id)} />
                  </View>
                  {historico === o.id && <OQueMudou observacao={o} />}
                </View>
              )}
            </View>
          );
        })}
      </View>
      {podeCriar && <Botao texto="Observação de outro serviço" icone={Plus} onPress={() => setEscolhendo(true)} />}
      {fim}
    </View>
  );
}

function OQueMudou({ observacao }: { observacao: ObservacaoCliente }) {
  const { C } = useTema();
  const { itens, erro, recarregar } = useHistoricoObs(observacao.id, observacao.atualizado_em);
  if (erro) return <Erro texto={erro} aoTentar={recarregar} />;
  if (!itens) return <Sk h={44} r={10} />;
  return (
    <View style={{ gap: 12 }}>
      {itens.map(h => (
        <View key={h.id} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: C.text4 }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.text }}>{ddmm(h.dia)}{h.autor && `, ${primeiroNome(h.autor)}`}</Text>
            {h.mudancas.map(([nome, de, para], i) => (
              <Text key={i} style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 19, color: C.text2 }}>
                {nome}{(de || para) && ': '}{!!de && <><Text style={{ textDecorationLine: 'line-through', color: C.text3 }}>{de}</Text> </>}{para}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
