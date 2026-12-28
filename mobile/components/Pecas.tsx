/**
 * @file Pecas.tsx
 * Peças de tela do app: painel, números, linha de lista, etiqueta, retrato, filtros, botões, campos,
 * folha que sobe pelo pé da tela e aviso curto. Medidas do web (`web/app/pecas.css`), cores do tema.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronDown, Minus, Plus, X, type LucideIcon } from 'lucide-react-native';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { useTema, type Paleta } from '@/lib/tema';
import { Toque } from '@/components/Toque';
import { Gaveta } from '@/components/Gaveta';
import { SecretText } from '@/components/Secret';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';

export const F = {
  normal: 'Schibsted_400Regular', medio: 'Schibsted_500Medium', semi: 'Schibsted_600SemiBold', forte: 'Schibsted_700Bold',
} as const;

// ── Superfícies e listas ──────────────────────────────────────

/** Painel: superfície com borda, a base de toda lista e de todo grupo de números. */
export function Painel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return <View style={[{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, overflow: 'hidden' }, style]}>{children}</View>;
}

/** Título de painel ou de seção, com uma ação opcional à direita. */
export function TituloPainel({ titulo, apoio, acao, style }: { titulo: string; apoio?: ReactNode; acao?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 16, letterSpacing: -0.2, color: C.text }}>{titulo}</Text>
        {typeof apoio === 'string' ? <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3, marginTop: 1 }}>{apoio}</Text> : apoio}
      </View>
      {!!acao && <View>{acao}</View>}
    </View>
  );
}

/** Ação em texto ("Ver tudo"), na cor de destaque. */
export function Atalho({ texto, onPress, icone: Icone }: { texto: string; onPress: () => void; icone?: LucideIcon }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} accessibilityRole="button" hitSlop={6} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent }}>{texto}</Text>
      {Icone && <Icone size={16} color={C.accent} strokeWidth={2.2} />}
    </Toque>
  );
}

export type Tom = 'neutro' | 'marca' | 'verde' | 'ambar' | 'rosa';
/** Fundo e texto de cada tom, para etiquetas e quadros de ícone. */
export function corDoTom(C: Paleta, tom: Tom): { fundo: string; texto: string } {
  if (tom === 'verde') return { fundo: C.greenSoft, texto: C.greenTexto };
  if (tom === 'ambar') return { fundo: C.amberSoft, texto: C.amberTexto };
  if (tom === 'rosa') return { fundo: C.roseSoft, texto: C.rose };
  if (tom === 'marca') return { fundo: C.primarySoft, texto: C.primaryTexto };
  return { fundo: C.trilho, texto: C.text2 };
}

export function Selo({ texto, tom = 'neutro', icone: Icone }: { texto: string; tom?: Tom; icone?: LucideIcon }) {
  const { C } = useTema();
  const { fundo, texto: cor } = corDoTom(C, tom);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7, backgroundColor: fundo }}>
      {Icone && <Icone size={12} color={cor} strokeWidth={2.2} />}
      <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 12.5, color: cor }}>{texto}</Text>
    </View>
  );
}

/** Situação do atendimento, com o mesmo nome e o mesmo tom em todas as telas. */
export const SITUACAO: Record<string, { rotulo: string; tom: Tom }> = {
  agendado: { rotulo: 'Agendado', tom: 'neutro' },
  confirmado: { rotulo: 'Confirmado', tom: 'marca' },
  concluido: { rotulo: 'Concluído', tom: 'verde' },
  cancelado: { rotulo: 'Cancelado', tom: 'rosa' },
  faltou: { rotulo: 'Faltou', tom: 'ambar' },
};
export function SeloSituacao({ status }: { status: string }) {
  const s = SITUACAO[status] ?? SITUACAO.agendado;
  return <Selo texto={s.rotulo} tom={s.tom} />;
}

export function iniciais(nome: string | null | undefined): string {
  return (nome || '?').trim().split(/\s+/).slice(0, 2).map(n => n[0] ?? '').join('').toUpperCase() || '?';
}

/** Retrato com as iniciais. Uma cor só, para o nome continuar sendo o que se lê primeiro. */
export function Retrato({ nome, tamanho = 40, claro = false }: { nome?: string | null; tamanho?: number; claro?: boolean }) {
  const { C } = useTema();
  return (
    <View accessible={false} style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: claro ? 'rgba(255,255,255,0.2)' : C.primarySoft }}>
      <Text style={{ fontFamily: F.forte, fontSize: Math.max(10, Math.round(tamanho * 0.33)), color: claro ? '#FFFFFF' : C.primaryTexto }}>{iniciais(nome)}</Text>
    </View>
  );
}

/** Quadro com ícone, para atalhos e linhas sem pessoa. */
export function QuadroIcone({ icone: Icone, tom = 'marca', tamanho = 40 }: { icone: LucideIcon; tom?: Tom; tamanho?: number }) {
  const { C } = useTema();
  const { fundo, texto } = corDoTom(C, tom);
  return (
    <View style={{ width: tamanho, height: tamanho, borderRadius: Math.round(tamanho * 0.28), alignItems: 'center', justifyContent: 'center', backgroundColor: fundo }}>
      <Icone size={Math.round(tamanho * 0.48)} color={texto} strokeWidth={1.9} />
    </View>
  );
}

/** Linha de lista: algo à esquerda, título e apoio no meio, valor à direita. `primeira` tira o fio de cima. */
export function Linha({ antes, titulo, apoio, depois, onPress, primeira = false, rotulo, children }: {
  antes?: ReactNode; titulo: ReactNode; apoio?: ReactNode; depois?: ReactNode; onPress?: () => void; primeira?: boolean; rotulo?: string; children?: ReactNode;
}) {
  const { C } = useTema();
  const miolo = (
    <>
      {antes}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {typeof titulo === 'string' ? <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{titulo}</Text> : titulo}
        {typeof apoio === 'string' ? <Text numberOfLines={2} style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{apoio}</Text> : apoio}
        {children}
      </View>
      {depois}
    </>
  );
  const estilo = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: primeira ? 0 : 1, borderTopColor: C.linha };
  return onPress
    ? <Toque onPress={onPress} accessibilityRole="button" accessibilityLabel={rotulo} style={estilo}>{miolo}</Toque>
    : <View style={estilo}>{miolo}</View>;
}

export type Numero = { rotulo: string; valor: string; apoio?: ReactNode; tom?: Tom; sigiloso?: boolean; onPress?: () => void };

/** Números lado a lado, dois por linha. Quando sobra um, ele ocupa a linha inteira (primeiro ou último). */
export function Numeros({ itens, destaquePrimeiro = false, style }: { itens: Numero[]; destaquePrimeiro?: boolean; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  const inteiro = (i: number) => itens.length % 2 === 1 && (destaquePrimeiro ? i === 0 : i === itens.length - 1);
  const deslocado = destaquePrimeiro && itens.length % 2 === 1 ? 1 : 0;
  return (
    <Painel style={[{ flexDirection: 'row', flexWrap: 'wrap' }, style]}>
      {itens.map((n, i) => {
        const direita = !inteiro(i) && (i - deslocado) % 2 === 1;
        const cima = i === 0 || (i === 1 && !inteiro(0));
        const valor = { fontFamily: F.forte, fontSize: 20, letterSpacing: -0.4, color: n.tom ? corDoTom(C, n.tom).texto : C.text };
        const miolo = (
          <>
            <Text numberOfLines={1} style={{ fontFamily: F.medio, fontSize: 13, color: C.text3 }}>{n.rotulo}</Text>
            {n.sigiloso
              ? <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={valor}>{n.valor}</SecretText>
              : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={valor}>{n.valor}</Text>}
            {typeof n.apoio === 'string' ? <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{n.apoio}</Text> : n.apoio}
          </>
        );
        const estilo = { width: (inteiro(i) ? '100%' : '50%') as `${number}%`, paddingHorizontal: 15, paddingVertical: 13, gap: 2, borderLeftWidth: direita ? 1 : 0, borderTopWidth: cima ? 0 : 1, borderColor: C.linha };
        return n.onPress
          ? <Toque key={n.rotulo} onPress={n.onPress} accessibilityRole="button" style={estilo}>{miolo}</Toque>
          : <View key={n.rotulo} style={estilo}>{miolo}</View>;
      })}
    </Painel>
  );
}

/** Ação de uma linha aberta: duas por fileira, com ícone e nome. Usar dentro de `AcoesDaLinha`. */
export function AcaoDaLinha({ icone: Icone, texto, cor, rotulo, onPress }: { icone: LucideIcon; texto: string; cor?: string; rotulo?: string; onPress: () => void }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <Icone size={16} color={cor ?? C.text2} strokeWidth={2.2} />
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: cor ?? C.text2 }}>{texto}</Text>
    </Toque>
  );
}
export const AcoesDaLinha = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 14 }}>{children}</View>
);

/** Linha tracejada. A borda tracejada de um lado só não aparece no iPhone: aqui a caixa inteira é tracejada e só o topo fica à vista. */
export function Tracejado({ cor, style }: { cor?: string; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return (
    <View pointerEvents="none" style={[{ height: 1, overflow: 'hidden' }, style]}>
      <View style={{ height: 4, marginHorizontal: -2, borderWidth: 1, borderStyle: 'dashed', borderColor: cor ?? C.border }} />
    </View>
  );
}

/** Lista vazia: ícone, o que falta e, quando dá, o que fazer. */
export function Vazio({ icone, titulo, texto, acao, style }: { icone: LucideIcon; titulo: string; texto?: string; acao?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return (
    <View style={[{ alignItems: 'center', paddingVertical: 34, paddingHorizontal: 24, gap: 6 }, style]}>
      <QuadroIcone icone={icone} tamanho={54} />
      <Text style={{ fontFamily: F.forte, fontSize: 16, color: C.text, textAlign: 'center', marginTop: 8 }}>{titulo}</Text>
      {!!texto && <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3, textAlign: 'center' }}>{texto}</Text>}
      {!!acao && <View style={{ marginTop: 10 }}>{acao}</View>}
    </View>
  );
}

export type Filtro = { key: string; label: string; n?: number | string };

/** Filtros em pílula, que rolam para o lado. `margem` compensa o recuo da tela. */
export function Filtros({ itens, ativo, onChange, margem = 16, style }: { itens: readonly Filtro[]; ativo: string; onChange: (k: string) => void; margem?: number; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={[{ flexGrow: 0 }, style]} contentContainerStyle={{ gap: 8, paddingHorizontal: margem }}>
      {itens.map(f => {
        const on = f.key === ativo;
        return (
          <Toque key={f.key} onPress={() => onChange(f.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: on ? C.accent : C.border, backgroundColor: on ? C.primarySoft : C.surface }}>
            <Text style={{ fontFamily: on ? F.forte : F.medio, fontSize: 14, color: on ? C.primaryTexto : C.text2 }}>{f.label}</Text>
            {f.n !== undefined && <Text style={{ fontFamily: F.medio, fontSize: 13, color: on ? C.primaryTexto : C.text3 }}>{f.n}</Text>}
          </Toque>
        );
      })}
    </ScrollView>
  );
}

// ── Botões e campos ───────────────────────────────────────────

export function Botao({ texto, icone: Icone, onPress, cheio = false, perigo = false, disabled = false, flex, rotulo }: {
  texto: string; icone?: LucideIcon; onPress: () => void; cheio?: boolean; perigo?: boolean; disabled?: boolean; flex?: number; rotulo?: string;
}) {
  const { C } = useTema();
  const cor = cheio ? C.sobre : perigo ? C.redTexto : C.primaryTexto;
  return (
    <Toque onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo ?? texto} accessibilityState={{ disabled }}
      style={{
        flex, minHeight: 46, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
        backgroundColor: cheio ? C.primary : C.surface, borderWidth: 1, borderColor: cheio ? C.primary : C.border, opacity: disabled ? 0.5 : 1,
      }}>
      {Icone && <Icone size={16} color={cor} strokeWidth={2} />}
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: cor, flexShrink: 1, textAlign: 'center' }}>{texto}</Text>
    </Toque>
  );
}

export function BotaoTexto({ texto, icone: Icone, onPress, disabled = false }: { texto: string; icone?: LucideIcon; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', opacity: disabled ? 0.5 : 1 }}>
      {Icone && <Icone size={16} color={C.accent} strokeWidth={2} />}
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent, flexShrink: 1 }}>{texto}</Text>
    </Toque>
  );
}

export function BotaoIcone({ icone: Icone, rotulo, onPress, disabled = false }: { icone: LucideIcon; rotulo: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo} accessibilityState={{ disabled }}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}>
      <Icone size={18} color={C.text2} strokeWidth={2} />
    </Toque>
  );
}

/** Escolha em pílulas. */
export function Opcoes({ rotulo, opcoes, marcada, aoEscolher, disabled = false }: {
  rotulo: string; opcoes: readonly (string | { valor: string; rotulo: string })[]; marcada: (o: string) => boolean; aoEscolher: (o: string) => void; disabled?: boolean;
}) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityLabel={rotulo}>
      {opcoes.map(o => {
        const { valor, rotulo: nome } = typeof o === 'string' ? { valor: o, rotulo: o } : o;
        const on = marcada(valor);
        return (
          <Toque key={valor} onPress={() => aoEscolher(valor)} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }}
            style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: on ? C.accent : C.border, backgroundColor: on ? C.primarySoft : C.surface }}>
            <Text style={{ fontFamily: on ? F.forte : F.medio, fontSize: 14, color: on ? C.primaryTexto : C.text2 }}>{nome}</Text>
          </Toque>
        );
      })}
    </View>
  );
}

/** Menos, valor e mais. */
export function Contador({ texto, menos, mais, aoMudar, semMenos = false }: { texto: string; menos: string; mais: string; aoMudar: (d: number) => void; semMenos?: boolean }) {
  const { C } = useTema();
  const botao = (rotulo: string, d: number, off: boolean, Icone: LucideIcon) => (
    <Toque onPress={() => aoMudar(d)} disabled={off} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: 42, height: 44, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}>
      <Icone size={16} color={C.text2} strokeWidth={2.2} />
    </Toque>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 1, borderColor: C.border, borderRadius: 11, backgroundColor: C.surface }}>
      {botao(menos, -1, semMenos, Minus)}
      <Text accessibilityLiveRegion="polite" style={{ minWidth: 62, textAlign: 'center', fontFamily: F.forte, fontSize: 14, color: C.text }}>{texto}</Text>
      {botao(mais, 1, false, Plus)}
    </View>
  );
}

/** `recuo` abre espaço à direita para um botão por cima do campo (o olho da senha, a busca do CEP). */
export function CampoTexto({ flex, recuo, ...p }: TextInputProps & { flex?: number; recuo?: number }) {
  const { C } = useTema();
  return (
    <TextInput autoComplete="off" placeholderTextColor={C.text4} {...p}
      style={{ flex, minHeight: p.multiline ? 88 : 46, textAlignVertical: p.multiline ? 'top' : 'center', opacity: p.editable === false ? 0.6 : 1, borderWidth: 1, borderColor: C.border, borderRadius: 11, paddingHorizontal: 13, paddingRight: recuo ?? 13, paddingVertical: 10, backgroundColor: C.bg, fontFamily: F.medio, fontSize: 15, color: C.text }} />
  );
}

/** Título de um campo, com o controle embaixo. */
export function Campo({ titulo, depois, children }: { titulo: string; depois?: ReactNode; children: ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ gap: 7 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{titulo}</Text>{depois}
      </View>
      {children}
    </View>
  );
}

export function Marcar({ texto, marcado, aoMudar, disabled = false, rotulo }: { texto: string; marcado: boolean; aoMudar: (v: boolean) => void; disabled?: boolean; rotulo?: string }) {
  const { C } = useTema();
  return (
    <Toque onPress={() => aoMudar(!marcado)} disabled={disabled} accessibilityRole="checkbox" accessibilityLabel={rotulo ?? texto} accessibilityState={{ checked: marcado, disabled }}
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: marcado ? C.primary : C.text4, backgroundColor: marcado ? C.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {marcado && <Check size={15} color={C.sobre} strokeWidth={3} />}
      </View>
      <Text style={{ flexShrink: 1, fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{texto}</Text>
    </Toque>
  );
}

/** Campo que abre uma lista (`ListaEmFolha`). Sem valor, mostra o convite em cinza. */
export function CampoEscolha({ valor, vazio, rotulo, onPress, disabled = false }: { valor?: string | null; vazio: string; rotulo: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={valor ? `${rotulo}: ${valor}` : rotulo} accessibilityState={{ disabled }}
      style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: C.bg, opacity: disabled ? 0.6 : 1 }}>
      <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 15, color: valor ? C.text : C.text4 }}>{valor || vazio}</Text>
      <ChevronDown size={17} color={C.text3} strokeWidth={2} />
    </Toque>
  );
}

/** Observação curta sobre fundo do tom, para o que precisa ser lido antes de seguir. */
export function Nota({ texto, tom = 'marca', icone: Icone, children }: { texto: ReactNode; tom?: Tom; icone?: LucideIcon; children?: ReactNode }) {
  const { C } = useTema();
  const { fundo, texto: cor } = corDoTom(C, tom);
  return (
    <View style={{ flexDirection: 'row', gap: 10, padding: 13, borderRadius: 13, backgroundColor: fundo }}>
      {Icone && <Icone size={17} color={cor} strokeWidth={2} style={{ marginTop: 1 }} />}
      <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
        <Text style={{ fontFamily: F.medio, fontSize: 13.5, lineHeight: 19, color: cor }}>{texto}</Text>
        {children}
      </View>
    </View>
  );
}

export function Erro({ texto, aoTentar }: { texto: string; aoTentar?: () => void }) {
  const { C } = useTema();
  return (
    <View style={{ gap: 6 }}>
      <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.redTexto }}>{texto}</Text>
      {aoTentar && <Botao texto="Tentar de novo" onPress={aoTentar} />}
    </View>
  );
}

/** Folha que sobe pelo pé da tela, com título, conteúdo que rola e pé fixo. */
export function Folha({ titulo, apoio, aoFechar, children, pe }: { titulo: string; apoio?: string; aoFechar: () => void; children: ReactNode; pe?: ReactNode }) {
  return <Gaveta titulo={titulo} apoio={apoio} aoFechar={aoFechar} pe={pe} corpo={{ gap: 18 }}>{children}</Gaveta>;
}

export type ItemDaLista = { chave: string; rotulo: string; valor?: string; cor?: string; marcado?: boolean };

/** Lista para escolher um item, dentro da folha. */
export function ListaEmFolha({ titulo, busca, itens: todos, aoEscolher, aoFechar }: { titulo: string; /** Placeholder da busca; sem ele, a lista não tem busca. */ busca?: string; itens: ItemDaLista[]; aoEscolher: (chave: string) => void; aoFechar: () => void }) {
  const { C } = useTema();
  const [texto, setTexto] = useState('');
  const itens = filtrarPorBusca(todos, texto, i => [i.rotulo]);
  return (
    <Folha titulo={titulo} aoFechar={aoFechar}>
      {busca && <BarraBusca valor={texto} onChange={setTexto} placeholder={busca} />}
      <View style={{ marginVertical: -8 }}>
        {itens.length === 0 && <Text style={{ paddingVertical: 18, textAlign: 'center', fontFamily: F.normal, fontSize: 14.5, color: C.text3 }}>Nada encontrado.</Text>}
        {itens.map((i, n) => (
          <Toque key={i.chave} onPress={() => aoEscolher(i.chave)} accessibilityRole="button" accessibilityState={{ selected: i.marcado }}
            style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 11, borderTopWidth: n ? 1 : 0, borderTopColor: C.border }}>
            {i.cor && <View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: i.cor, borderWidth: 1, borderColor: C.border }} />}
            <Text style={{ flex: 1, fontFamily: i.marcado ? F.forte : F.medio, fontSize: 15, color: i.marcado ? C.primaryTexto : C.text }}>{i.rotulo}</Text>
            {i.valor && <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{i.valor}</Text>}
            {i.marcado && <Check size={17} color={C.primaryTexto} strokeWidth={2.4} />}
          </Toque>
        ))}
      </View>
    </Folha>
  );
}

export type AvisoDaTela = { chave: number; texto: string; erro?: boolean; desfazer?: () => void };

/** Aviso curto no pé da tela. Some sozinho em 5 segundos; com erro, espera o toque. */
export function AvisoCurto({ aviso, sair }: { aviso: AvisoDaTela | null; sair: () => void }) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const reduzir = useReducedMotion();
  const fechar = useRef(sair);
  useEffect(() => { fechar.current = sair; });
  useEffect(() => {
    if (!aviso || aviso.erro) return;
    const t = setTimeout(() => fechar.current(), 5000);
    return () => clearTimeout(t);
  }, [aviso]);
  if (!aviso) return null;
  return (
    <MotiView key={aviso.chave} from={{ opacity: reduzir ? 1 : 0, translateY: reduzir ? 0 : 10 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}
      accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingLeft: 16, paddingRight: 6, borderRadius: 13, borderWidth: 1, borderColor: aviso.erro ? C.redTexto : C.border, backgroundColor: aviso.erro ? C.redSoft : C.surface, shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
        <Text accessibilityRole={aviso.erro ? 'alert' : undefined} style={{ flex: 1, paddingVertical: 10, fontFamily: F.semi, fontSize: 13.5, color: aviso.erro ? C.redTexto : C.text }}>{aviso.texto}</Text>
        {aviso.desfazer && (
          <Toque onPress={() => { const d = aviso.desfazer!; sair(); d(); }} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.forte, fontSize: 13.5, color: C.primaryTexto }}>Desfazer</Text>
          </Toque>
        )}
        <BotaoIcone icone={X} rotulo="Fechar aviso" onPress={sair} />
      </View>
    </MotiView>
  );
}
