/**
 * As quatro escolhas do agendamento (quem vem, o que vai fazer, com quem e quando), uma embaixo da
 * outra: a que falta fica aberta, as prontas viram uma linha com "Trocar".
 */
import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { MotiView } from 'moti';
import { Check, UserPlus } from 'lucide-react-native';
import { BarraBusca } from '@/components/BarraBusca';
import { Sk } from '@/components/Esqueleto';
import { Entrada } from '@/components/Formulario';
import { Botao, BotaoTexto, Erro, F, Linha, QuadroIcone, Retrato } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { entrada } from '@/lib/movimento';
import { useTema } from '@/lib/tema';
import { filtrarPorBusca } from '@shared/busca';
import { formatarDuracao } from '@shared/dominio';
import { formatarMoeda } from '@shared/moeda';

/** Uma escolha. `valor` é o que já foi escolhido, mostrado com a etapa fechada. */
export function PassoAgendar({ numero, pergunta, valor, aberto, aoTocar, travado = false, children }: {
  numero: number; pergunta: string; valor: ReactNode; aberto: boolean; aoTocar: () => void; travado?: boolean; children: ReactNode;
}) {
  const { C } = useTema();
  const pronto = !!valor;
  return (
    <View style={{ borderTopWidth: numero > 1 ? 1 : 0, borderTopColor: C.linha }}>
      <Toque onPress={aoTocar} disabled={travado} accessibilityRole="button" accessibilityState={{ expanded: aberto, disabled: travado }}
        style={{ minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: pronto ? C.greenSoft : C.primarySoft }}>
          {pronto ? <Check size={15} color={C.greenTexto} strokeWidth={2.6} /> : <Text style={{ fontFamily: F.forte, fontSize: 13.5, color: C.primaryTexto }}>{numero}</Text>}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {pronto && !aberto ? valor : <Text style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>{pergunta}</Text>}
        </View>
        {pronto && !aberto && !travado && <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent }}>Trocar</Text>}
      </Toque>
      {aberto && (
        <MotiView from={{ opacity: 0, translateY: -6 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()} style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
          {children}
        </MotiView>
      )}
    </View>
  );
}

/** O que foi escolhido, na etapa fechada: retrato opcional, nome e uma linha de apoio. */
export function EscolhaFeita({ retrato, titulo, apoio }: { retrato?: string; titulo: string; apoio?: ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {!!retrato && <Retrato nome={retrato} tamanho={34} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 15.5, color: C.text }}>{titulo}</Text>
        {typeof apoio === 'string' ? <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{apoio}</Text> : apoio}
      </View>
    </View>
  );
}

const CLIENTES_NA_LISTA = 5;
export type ClienteOpcao = { id: string; nome: string; telefone?: string | null };

/** Busca de cliente dentro da etapa. `aoCadastrar` só vem para quem pode cadastrar. */
export function EscolherCliente({ clientes, busca, aoBuscar, carregando, erro, aoTentar, aoEscolher, aoCadastrar }: {
  clientes: ClienteOpcao[]; busca: string; aoBuscar: (v: string) => void; carregando: boolean; erro: string; aoTentar: () => void;
  aoEscolher: (c: ClienteOpcao) => void; aoCadastrar?: () => void;
}) {
  const { C } = useTema();
  const texto = busca.trim();
  return (
    <View style={{ gap: 8 }}>
      <BarraBusca valor={busca} onChange={aoBuscar} placeholder="Nome ou telefone" />
      {erro ? <Erro texto={erro} aoTentar={aoTentar} />
        : carregando ? <View style={{ gap: 8, paddingTop: 4 }}>{[1, 2, 3].map(i => <Sk key={i} h={44} r={10} />)}</View>
        : (
          <View style={{ marginHorizontal: -16 }}>
            {clientes.slice(0, CLIENTES_NA_LISTA).map((c, i) => (
              <Linha key={c.id} primeira={i === 0} antes={<Retrato nome={c.nome} tamanho={36} />} titulo={c.nome} apoio={c.telefone ?? undefined} onPress={() => aoEscolher(c)} />
            ))}
          </View>
        )}
      {!erro && !carregando && clientes.length === 0 && <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Nenhuma cliente encontrada.</Text>}
      {!erro && clientes.length > CLIENTES_NA_LISTA && <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>E mais {clientes.length - CLIENTES_NA_LISTA}. Digite para achar.</Text>}
      {aoCadastrar && (
        <View style={{ marginHorizontal: -16 }}>
          <Linha antes={<QuadroIcone icone={UserPlus} tamanho={36} />} titulo={texto ? `Cadastrar "${texto}"` : 'Cadastrar nova cliente'} onPress={aoCadastrar} />
        </View>
      )}
    </View>
  );
}

/** Cadastro rápido, sem sair do agendamento: só nome e telefone. */
export function CadastroRapido({ nome, telefone, aoMudarNome, aoMudarTelefone, podeSalvar, salvando, aoSalvar, aoVoltar }: {
  nome: string; telefone: string; aoMudarNome: (v: string) => void; aoMudarTelefone: (v: string) => void;
  podeSalvar: boolean; salvando: boolean; aoSalvar: () => void; aoVoltar: () => void;
}) {
  return (
    <View style={{ gap: 14 }}>
      <Entrada titulo="Nome completo" obrigatorio value={nome} onChangeText={aoMudarNome} autoCapitalize="words" autoFocus={!nome} />
      <Entrada titulo="Telefone com WhatsApp" obrigatorio value={telefone} onChangeText={aoMudarTelefone} keyboardType="phone-pad" maxLength={15} placeholder="(11) 90000-0000" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao flex={1} texto="Voltar" onPress={aoVoltar} disabled={salvando} />
        <Botao flex={2} cheio texto={salvando ? 'Cadastrando…' : 'Cadastrar e selecionar'} onPress={aoSalvar} disabled={!podeSalvar || salvando} />
      </View>
    </View>
  );
}

const SERVICOS_NA_LISTA = 8;
export type ServicoOpcao = { id: string; nome: string; preco: number; duracao_minutos: number; categoriaCor?: string };

/** Lista de serviços com busca. `costuma` é o serviço que a cliente mais faz: vem primeiro. */
export function EscolherServico({ servicos, costuma, aoEscolher }: { servicos: ServicoOpcao[]; costuma?: string | null; aoEscolher: (s: ServicoOpcao) => void }) {
  const { C } = useTema();
  const [busca, setBusca] = useState('');
  const [todos, setTodos] = useState(false);
  const achados = filtrarPorBusca(servicos, busca, s => [s.nome]);
  const ordem = costuma && !busca ? [...achados.filter(s => s.id === costuma), ...achados.filter(s => s.id !== costuma)] : achados;
  const lista = todos ? ordem : ordem.slice(0, SERVICOS_NA_LISTA);
  if (servicos.length === 0) return <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Nenhum serviço ativo cadastrado.</Text>;
  return (
    <View style={{ gap: 8 }}>
      <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar serviço" />
      <View style={{ marginHorizontal: -16 }}>
        {lista.map((s, i) => (
          <Linha key={s.id} primeira={i === 0} onPress={() => aoEscolher(s)} antes={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.categoriaCor ?? C.accent }} />}
            titulo={s.nome} apoio={`${formatarDuracao(s.duracao_minutos)}${s.id === costuma && !busca ? ', costuma fazer' : ''}`}
            depois={<Text style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{formatarMoeda(s.preco)}</Text>} />
        ))}
      </View>
      {lista.length === 0 && <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Nenhum serviço com esse nome.</Text>}
      {ordem.length > lista.length && <BotaoTexto texto={`Ver todos os ${ordem.length} serviços`} onPress={() => setTodos(true)} />}
    </View>
  );
}

/** Quem vai atender. `livre` diz se a pessoa tem vaga (na hora escolhida ou a primeira do dia), quando dá para saber. */
export function EscolherProfissional({ profissionais, marcada, livre, aoEscolher }: {
  profissionais: { id: string; nome: string }[]; marcada: string | null; livre: (id: string) => string | null; aoEscolher: (p: { id: string; nome: string }) => void;
}) {
  const { C } = useTema();
  return (
    <View style={{ marginHorizontal: -16 }}>
      {profissionais.map((p, i) => (
        <Linha key={p.id} primeira={i === 0} antes={<Retrato nome={p.nome} tamanho={38} />} titulo={p.nome} apoio={livre(p.id) ?? undefined} onPress={() => aoEscolher(p)}
          depois={marcada === p.id ? <Check size={18} color={C.primaryTexto} strokeWidth={2.4} /> : undefined} />
      ))}
    </View>
  );
}
