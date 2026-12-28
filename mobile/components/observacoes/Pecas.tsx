/**
 * @file observacoes/Pecas.tsx
 * Peças de tela das observações no app: botões, opções, contador, campo de texto, folha que sobe
 * pelo pé da tela e aviso curto. Toda cor vem de `useTema()`.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View, type TextInputProps } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Minus, Plus, X, type LucideIcon } from 'lucide-react-native';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { useTema } from '@/lib/tema';

export const F = {
  normal: 'PlusJakartaSans_400Regular', medio: 'PlusJakartaSans_500Medium', semi: 'PlusJakartaSans_600SemiBold', forte: 'PlusJakartaSans_700Bold',
} as const;

export function Botao({ texto, icone: Icone, onPress, cheio = false, perigo = false, disabled = false, flex, rotulo }: {
  texto: string; icone?: LucideIcon; onPress: () => void; cheio?: boolean; perigo?: boolean; disabled?: boolean; flex?: number; rotulo?: string;
}) {
  const { C } = useTema();
  const cor = cheio ? '#fff' : perigo ? C.redTexto : C.primaryTexto;
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo ?? texto} accessibilityState={{ disabled }}
      style={{
        flex, minHeight: 44, paddingHorizontal: 14, borderRadius: 11, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center',
        backgroundColor: cheio ? C.primary : C.surface, borderWidth: 1, borderColor: cheio ? C.primary : C.border, opacity: disabled ? 0.5 : 1,
      }}>
      {Icone && <Icone size={16} color={cor} strokeWidth={2} />}
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: cor, flexShrink: 1, textAlign: 'center' }}>{texto}</Text>
    </TouchableOpacity>
  );
}

export function BotaoTexto({ texto, icone: Icone, onPress, disabled = false }: { texto: string; icone?: LucideIcon; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', opacity: disabled ? 0.5 : 1 }}>
      {Icone && <Icone size={16} color={C.primaryTexto} strokeWidth={2} />}
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.primaryTexto, flexShrink: 1 }}>{texto}</Text>
    </TouchableOpacity>
  );
}

export function BotaoIcone({ icone: Icone, rotulo, onPress, disabled = false }: { icone: LucideIcon; rotulo: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo} accessibilityState={{ disabled }}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}>
      <Icone size={18} color={C.text2} strokeWidth={2} />
    </TouchableOpacity>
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
          <TouchableOpacity key={valor} onPress={() => aoEscolher(valor)} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }}
            style={{ minHeight: 40, paddingHorizontal: 13, borderRadius: 10, justifyContent: 'center', borderWidth: 1, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primary : C.surface }}>
            <Text style={{ fontFamily: on ? F.semi : F.medio, fontSize: 14, color: on ? '#fff' : C.text2 }}>{nome}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Menos, valor e mais. */
export function Contador({ texto, menos, mais, aoMudar, semMenos = false }: { texto: string; menos: string; mais: string; aoMudar: (d: number) => void; semMenos?: boolean }) {
  const { C } = useTema();
  const botao = (rotulo: string, d: number, off: boolean, Icone: LucideIcon) => (
    <TouchableOpacity onPress={() => aoMudar(d)} disabled={off} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: 42, height: 44, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}>
      <Icone size={16} color={C.text2} strokeWidth={2.2} />
    </TouchableOpacity>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 1, borderColor: C.border, borderRadius: 11, backgroundColor: C.surface }}>
      {botao(menos, -1, semMenos, Minus)}
      <Text accessibilityLiveRegion="polite" style={{ minWidth: 62, textAlign: 'center', fontFamily: F.forte, fontSize: 14, color: C.text }}>{texto}</Text>
      {botao(mais, 1, false, Plus)}
    </View>
  );
}

export function CampoTexto({ flex, ...p }: TextInputProps & { flex?: number }) {
  const { C } = useTema();
  return (
    <TextInput autoComplete="off" placeholderTextColor={C.text4} {...p}
      style={{ flex, minHeight: 46, borderWidth: 1, borderColor: C.border, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 10, backgroundColor: C.bg, fontFamily: F.medio, fontSize: 15, color: C.text }} />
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
    <TouchableOpacity onPress={() => aoMudar(!marcado)} disabled={disabled} accessibilityRole="checkbox" accessibilityLabel={rotulo ?? texto} accessibilityState={{ checked: marcado, disabled }}
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: marcado ? C.primary : C.text4, backgroundColor: marcado ? C.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {marcado && <Check size={15} color="#fff" strokeWidth={3} />}
      </View>
      <Text style={{ flexShrink: 1, fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{texto}</Text>
    </TouchableOpacity>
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
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const reduzir = useReducedMotion();
  return (
    <Modal visible transparent animationType={reduzir ? 'none' : 'slide'} onRequestClose={aoFechar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#18102675', paddingTop: insets.top + 12 }}>
        <Pressable onPress={aoFechar} accessible={false} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
        <View accessibilityViewIsModal style={{ maxHeight: '100%', flexShrink: 1, backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: pe ? 0 : insets.bottom }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 18, color: C.text }}>{titulo}</Text>
              {!!apoio && <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{apoio}</Text>}
            </View>
            <BotaoIcone icone={X} rotulo="Fechar" onPress={aoFechar} />
          </View>
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>{children}</ScrollView>
          {pe && <View style={{ padding: 14, paddingBottom: insets.bottom + 14, gap: 10, borderTopWidth: 1, borderTopColor: C.border }}>{pe}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export type ItemDaLista = { chave: string; rotulo: string; valor?: string; cor?: string; marcado?: boolean };

/** Lista para escolher um item, dentro da folha. */
export function ListaEmFolha({ titulo, itens, aoEscolher, aoFechar }: { titulo: string; itens: ItemDaLista[]; aoEscolher: (chave: string) => void; aoFechar: () => void }) {
  const { C } = useTema();
  return (
    <Folha titulo={titulo} aoFechar={aoFechar}>
      <View style={{ marginVertical: -8 }}>
        {itens.map((i, n) => (
          <TouchableOpacity key={i.chave} onPress={() => aoEscolher(i.chave)} accessibilityRole="button" accessibilityState={{ selected: i.marcado }}
            style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 11, borderTopWidth: n ? 1 : 0, borderTopColor: C.border }}>
            {i.cor && <View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: i.cor, borderWidth: 1, borderColor: C.border }} />}
            <Text style={{ flex: 1, fontFamily: i.marcado ? F.forte : F.medio, fontSize: 15, color: i.marcado ? C.primaryTexto : C.text }}>{i.rotulo}</Text>
            {i.valor && <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{i.valor}</Text>}
            {i.marcado && <Check size={17} color={C.primaryTexto} strokeWidth={2.4} />}
          </TouchableOpacity>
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
          <TouchableOpacity onPress={() => { const d = aviso.desfazer!; sair(); d(); }} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.forte, fontSize: 13.5, color: C.primaryTexto }}>Desfazer</Text>
          </TouchableOpacity>
        )}
        <BotaoIcone icone={X} rotulo="Fechar aviso" onPress={sair} />
      </View>
    </MotiView>
  );
}
