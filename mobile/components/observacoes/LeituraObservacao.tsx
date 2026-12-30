/**
 * @file observacoes/LeituraObservacao.tsx
 * A observação de uma cliente no app: o que está em andamento, os campos preenchidos e o resumo em
 * linhas. `ObservacoesDoHorario` é o bloco completo do atendimento e do agendamento.
 */
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { CalendarDays, Check, CircleAlert, Hourglass, NotebookPen, Pencil, Plus, Sprout } from 'lucide-react-native';
import { Sk } from '@/components/Esqueleto';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import {
  TONS, andamentoEmTexto, curvaturaDe, ddmm, diferencas, linhasDaObservacao, motivoEPrazo, prazoVenceu, temAnotacao, valorDe, valorEmTexto,
  type CampoComDono, type EmAndamento, type Formula, type LinhaResumo, type MapaCilios, type ObservacaoDoServico, type Valores,
} from '@shared/observacoes';
import { salvarObservacao } from '@shared/observacoes-consultas';
import { chaveDiaBRT, hojeBRT, somarDias } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { useEditorObservacao } from './EditorObservacao';
import { MapaDosCilios } from './OlhoCilios';
import { Botao, BotaoTexto, Erro, F } from '@/components/Pecas';
import { useAtualizarObs, useFotoObs, useObservacoes } from './useObservacoes';

export type ClienteObs = { id: string; nome: string };

/** Atendimento como as telas do app o carregam: um serviço só ou vários. */
type AtendimentoComServicos = {
  servico_id?: string | null;
  servico?: { id?: string } | null;
  agendamento_servicos?: { ordem?: number; servico?: { id?: string } | null }[] | null;
};

type MarcavelNaAgenda = AtendimentoComServicos & { status: string; observacao?: string | null; cliente?: { id?: string } | null };

/** Ids dos serviços de um atendimento, na ordem em que foram marcados. */
export function servicosDoHorario(a: AtendimentoComServicos): string[] {
  const linhas = [...(a.agendamento_servicos ?? [])].sort((x, y) => (x.ordem ?? 0) - (y.ordem ?? 0)).map(l => l.servico?.id);
  const ids = linhas.some(Boolean) ? linhas : [a.servico?.id ?? a.servico_id];
  return ids.filter((i): i is string => !!i);
}

/** Faixa com a proporção de cada cor da mistura. */
export function FaixaDeCor({ itens, largura }: { itens: Formula['itens']; largura?: number }) {
  const { C } = useTema();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', gap: 2, width: largura, height: 26, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: C.border }}>
      {itens.map((i, n) => <View key={n} style={{ flex: i.p, backgroundColor: TONS[i.n] ?? C.text4 }} />)}
    </View>
  );
}

export function FotoObs({ caminho, nome, local }: { caminho: string; nome: string; local?: string }) {
  const { C } = useTema();
  const { url, erro } = useFotoObs(local ? null : caminho);
  if (erro) return <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Não foi possível abrir a foto.</Text>;
  const uri = local ?? url;
  return uri ? <Image source={{ uri }} accessibilityLabel={nome} style={{ width: 132, height: 132, marginTop: 5, borderRadius: 12 }} /> : <Sk w={132} h={132} r={12} style={{ marginTop: 5 }} />;
}

/** Algo temporário: o que não pode passar batido no atendimento. */
export function AndamentoVer({ x, aoTerminar, aoProrrogar, ocupado = false }: {
  x: EmAndamento; aoTerminar?: () => void; aoProrrogar?: () => void; ocupado?: boolean;
}) {
  const { C } = useTema();
  const hoje = hojeBRT();
  const venceu = prazoVenceu(x, hoje);
  const Icone = venceu ? Hourglass : x.oque === 'Deixando crescer' ? Sprout : CircleAlert;
  const cor = venceu ? C.rose : C.amberTexto;
  const apoio = motivoEPrazo(x, hoje);
  return (
    <View style={{ flexDirection: 'row', gap: 11, padding: 13, borderRadius: 12, backgroundColor: venceu ? C.roseSoft : C.amberSoft }}>
      <Icone size={20} color={cor} strokeWidth={2} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: F.forte, fontSize: 15, lineHeight: 20, color: cor }}>{andamentoEmTexto(x)}</Text>
        {!!x.cuidado && <Text style={{ marginTop: 2, fontFamily: F.semi, fontSize: 14, color: cor }}>{x.cuidado}.</Text>}
        {!!apoio && <Text style={{ marginTop: 4, fontFamily: F.medio, fontSize: 14, color: cor }}>{apoio}</Text>}
        {venceu && aoTerminar && aoProrrogar && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 9 }}>
            <Botao texto="Acabou" icone={Check} disabled={ocupado} onPress={aoTerminar} />
            <Botao texto="Mais 30 dias" disabled={ocupado} onPress={aoProrrogar} />
          </View>
        )}
      </View>
    </View>
  );
}

/** O valor de um campo, com o desenho próprio de cada tipo. */
function ValorDoCampo({ campo, valores, curvatura }: { campo: CampoComDono; valores: Valores; curvatura?: string }) {
  const { C } = useTema();
  const v = valorDe(campo, valores);
  const texto = { fontFamily: F.semi, fontSize: 15, color: C.text } as const;
  if (campo.tipo === 'mapa') return <MapaDosCilios mapa={v as MapaCilios} curvatura={curvatura} />;
  if (campo.tipo === 'foto') return <FotoObs caminho={v as string} nome={campo.nome} />;
  if (campo.tipo === 'tempo') return <Text style={texto}><Text style={{ fontFamily: F.forte, fontSize: 21 }}>{v as number}</Text> min</Text>;
  if (campo.tipo === 'formula') {
    const f = v as Formula;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
        {f.itens.length > 0 && <FaixaDeCor itens={f.itens} largura={74} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ ...texto, fontFamily: F.medio }}>
            {f.itens.length > 1
              ? f.itens.map((i, n) => <Text key={n}>{n > 0 && ' + '}<Text style={{ fontFamily: F.forte }}>{i.p}</Text> {i.n}</Text>)
              : <Text style={{ fontFamily: F.forte }}>{f.itens[0]?.n ?? f.marca}</Text>}
          </Text>
          {!!f.marca && f.itens.length > 0 && <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>{f.marca}</Text>}
        </View>
      </View>
    );
  }
  return <Text style={texto}>{valorEmTexto(campo, valores)}</Text>;
}

/** Tudo o que está em andamento e os campos preenchidos. `soAviso` mostra só o que vai no aviso. */
export function CorpoDaObservacao({ item, clienteId, soAviso = false }: { item: ObservacaoDoServico; clienteId: string; soAviso?: boolean }) {
  const { C } = useTema();
  const { pode } = usePermissoes();
  const atualizar = useAtualizarObs();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const { observacao: o, campos } = item;
  if (!o) return null;
  const todos = campos.filter(c => valorDe(c, o.valores) !== null);
  const doAviso = soAviso ? todos.filter(c => c.aviso) : todos;
  // Nada marcado para o aviso: melhor mostrar tudo do que um bloco vazio.
  const preenchidos = doAviso.length || o.andamento.length ? doAviso : todos;
  const largo = (c: CampoComDono) => ['mapa', 'formula', 'foto'].includes(c.tipo) || valorEmTexto(c, o.valores).length > 18;

  async function mudar(andamento: EmAndamento[]) {
    if (ocupado) return;
    setOcupado(true); setErro('');
    try {
      const antes = { valores: o!.valores, andamento: o!.andamento };
      const depois = { valores: o!.valores, andamento };
      await salvarObservacao(supabase, { clienteId, servicoId: item.servico.id, rascunho: depois, mudancas: diferencas(campos, antes, depois), base: o!.atualizado_em });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      await atualizar.observacoes();
      setOcupado(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      {o.andamento.map(x => (
        <AndamentoVer key={x.id} x={x} ocupado={ocupado}
          aoTerminar={pode('clientes.editar') ? () => void mudar(o.andamento.filter(i => i.id !== x.id)) : undefined}
          aoProrrogar={() => void mudar(o.andamento.map(i => (i.id === x.id ? { ...i, ate: somarDias(hojeBRT(), 30) } : i)))} />
      ))}
      {!!erro && <Erro texto={erro} />}
      {preenchidos.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 12 }}>
          {preenchidos.map(c => (
            <View key={c.id} style={largo(c) ? { width: '100%' } : { flexGrow: 1, flexBasis: '40%', minWidth: 118 }}>
              <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3, marginBottom: 1 }}>{c.nome}</Text>
              <ValorDoCampo campo={c} valores={o.valores} curvatura={curvaturaDe(campos, o.valores)} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const ICONE_DA_LINHA = { recado: CalendarDays, andamento: CircleAlert, campos: NotebookPen } as const;

/** Uma ou poucas linhas, para onde não cabe o bloco (Início e Comanda). */
export function LinhasDaObservacao({ linhas, maximo, cor }: { linhas: LinhaResumo[]; maximo?: number; /** Cor única, para fundo escuro nos dois temas. */ cor?: string }) {
  const { C } = useTema();
  return (
    <>
      {linhas.map((l, i) => {
        const Icone = ICONE_DA_LINHA[l.tipo];
        const forte = l.tipo === 'andamento';
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ marginTop: 2 }}><Icone size={15} color={cor ?? (forte ? C.amberTexto : C.text3)} strokeWidth={2} /></View>
            <Text numberOfLines={maximo} style={{ flex: 1, fontFamily: forte ? F.semi : F.medio, fontSize: 14, lineHeight: 19, color: cor ?? (forte ? C.amberTexto : C.text2) }}>{l.texto}</Text>
          </View>
        );
      })}
    </>
  );
}

/** Resumo de um atendimento em linhas. Com observação sem nada marcado para o aviso, diz que ela existe. */
export function resumoDoHorario(itens: ObservacaoDoServico[], recado?: string | null): LinhaResumo[] {
  const l = linhasDaObservacao(itens, hojeBRT(), recado);
  const semMarcado = !l.some(x => x.tipo !== 'recado') && itens.some(temAnotacao);
  return !semMarcado ? l : [...l, { tipo: 'campos', texto: 'Tem observação. Toque para ver.' }];
}

/** O sinal no cartão da agenda: o que está em andamento ou só que há algo escrito. */
export type MarcaDoCartao = { texto: string; andamento: boolean } | null;
export function marcaDaObservacao(itens: ObservacaoDoServico[], recado?: string | null): MarcaDoCartao {
  const x = itens.flatMap(i => i.observacao?.andamento ?? [])[0];
  if (x) return { texto: andamentoEmTexto(x), andamento: true };
  if (itens.some(temAnotacao)) return { texto: 'Tem observação', andamento: false };
  return recado?.trim() ? { texto: 'Tem observação deste horário', andamento: false } : null;
}

/** A marca de cada atendimento da lista. Concluído ou com falta não interessa mais. */
export function useMarcasDoDia(ags: MarcavelNaAgenda[]) {
  const obs = useObservacoes(ags.map(a => a.cliente?.id));
  return (a: MarcavelNaAgenda) => (obs.disponivel && a.status !== 'concluido' && a.status !== 'faltou'
    ? marcaDaObservacao(obs.de(a.cliente?.id, servicosDoHorario(a)), a.observacao) : null);
}

/** O ícone da marca, para o canto do cartão da agenda. */
export function IconeDaMarca({ marca, tamanho = 14 }: { marca: NonNullable<MarcaDoCartao>; tamanho?: number }) {
  const { C } = useTema();
  const Icone = marca.andamento ? CircleAlert : NotebookPen;
  return <View accessible accessibilityRole="image" accessibilityLabel={marca.texto}><Icone size={tamanho} color={marca.andamento ? C.amberTexto : C.text3} strokeWidth={2.2} /></View>;
}

/**
 * Bloco completo das observações de um atendimento: o recado do horário e uma observação por
 * procedimento, com editar e anotar. Sem a 115, sobra só o recado, como antes.
 */
export function ObservacoesDoHorario({ cliente, servicoIds, recado, soAviso = false, sobre = 'fundo' }: {
  cliente: ClienteObs; servicoIds: string[]; recado?: string | null;
  /** Só o que está em andamento e o que vai no aviso (ao agendar). */
  soAviso?: boolean;
  /** Onde o bloco fica: no fundo da tela ou dentro de um cartão (a cor inverte). */
  sobre?: 'fundo' | 'cartao';
}) {
  const { C } = useTema();
  const { pode } = usePermissoes();
  const obs = useObservacoes([cliente.id]);
  const { editar, editor, salvo } = useEditorObservacao();
  const texto = recado?.trim();
  const bloco = { padding: 15, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: sobre === 'cartao' ? C.bg : C.surface, gap: 10 } as const;

  const nota = (comTitulo: boolean) => !!texto && (
    <View style={{ ...bloco, flexDirection: 'row' }}>
      <CalendarDays size={18} color={C.primaryTexto} strokeWidth={2} />
      <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, lineHeight: 20, color: C.text2 }}>
        {comTitulo && <Text style={{ fontFamily: F.forte, color: C.text }}>Só neste horário: </Text>}{texto}
      </Text>
    </View>
  );
  if (!obs.disponivel && !obs.carregando && !obs.erro) return nota(false) || null;
  if (obs.erro) return <View style={{ gap: 10 }}>{nota(true)}<View style={bloco}><Erro texto={obs.erro} aoTentar={obs.recarregar} /></View></View>;
  if (obs.carregando) return <View style={{ gap: 10 }}>{nota(true)}<View style={bloco} accessibilityLabel="Carregando a observação"><Sk w={160} h={15} /><Sk h={46} r={10} /></View></View>;

  const itens = obs.de(cliente.id, servicoIds);
  const podeAnotar = pode('clientes.editar');
  if (!itens.length) return nota(true) || null;

  return (
    <View style={{ gap: 10 }}>
      {nota(true)}
      {itens.map(item => {
        const o = temAnotacao(item) ? item.observacao : null;
        const outro = item.feitos.find(f => f.id !== item.servico.id);
        return (
          <View key={item.servico.id} style={bloco}>
            <View style={{ minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text accessibilityRole="header" style={{ flex: 1, fontFamily: F.forte, fontSize: 15, color: C.text }}>{itens.length > 1 ? item.servico.nome : 'Observação deste serviço'}</Text>
              {o && podeAnotar && <BotaoTexto texto="Editar" icone={Pencil} onPress={() => editar({ cliente, item })} />}
            </View>
            {o ? (
              <>
                <CorpoDaObservacao item={item} clienteId={cliente.id} soAviso={soAviso} />
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                  Atualizada em {ddmm(chaveDiaBRT(o.atualizado_em))}{o.autor && ` por ${primeiroNome(o.autor)}`}.{outro && ` É a mesma de ${item.servico.nome.toLowerCase()}.`}
                </Text>
              </>
            ) : (
              <>
                <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text2 }}>
                  Nada anotado para {primeiroNome(cliente.nome)} neste serviço.{podeAnotar && ' O que você escrever aqui volta em todo horário dela.'}
                </Text>
                {podeAnotar && <View style={{ alignSelf: 'flex-start' }}><Botao texto="Anotar" icone={Plus} onPress={() => editar({ cliente, item })} /></View>}
              </>
            )}
          </View>
        );
      })}
      {salvo}
      {editor}
    </View>
  );
}
