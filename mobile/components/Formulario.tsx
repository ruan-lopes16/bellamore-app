/**
 * @file Formulario.tsx
 * Moldura das telas de cadastro e edição do app: a faixa com voltar no topo, os campos agrupados em
 * painéis e o botão de gravar fixo no pé, sempre ao alcance do polegar.
 */
import type { ReactNode, Ref } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import type { LucideIcon } from 'lucide-react-native';
import { TopoFormulario } from '@/components/CabecalhoTela';
import { SkFormulario } from '@/components/Esqueleto';
import { Botao, Campo, CampoTexto, F, Painel, TituloPainel, Vazio } from '@/components/Pecas';
import { entrada } from '@/lib/movimento';
import { useTema } from '@/lib/tema';

export type AcaoFormulario = { texto: string; onPress: () => void; disabled?: boolean; carregando?: boolean; icone?: LucideIcon };

/**
 * `acao` é o botão do pé (carregando = "Salvando…", sem segundo toque). `semAbas` soma o recuo do
 * aparelho, para as telas sem a barra de abas embaixo. `pe` troca o botão por outro conteúdo.
 */
export function TelaFormulario({ titulo, rotulo, apoio, voltar, acoesTopo, topo, acao, pe, antesDoBotao, carregando = false, semAbas = false, rolagem, children }: {
  titulo: string; rotulo?: string; apoio?: ReactNode; voltar: () => void; acoesTopo?: ReactNode; topo?: ReactNode;
  acao?: AcaoFormulario; pe?: ReactNode; antesDoBotao?: ReactNode; carregando?: boolean; semAbas?: boolean; rolagem?: Ref<ScrollView>; children?: ReactNode;
}) {
  const { C } = useTema();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView ref={rolagem} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        <TopoFormulario titulo={titulo} rotulo={rotulo} apoio={apoio} voltar={voltar} acoes={acoesTopo}>{topo}</TopoFormulario>
        {carregando
          ? <SkFormulario campos={5} style={{ paddingTop: 20, paddingHorizontal: 16 }} />
          : (
            <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()} style={{ padding: 16, gap: 14 }}>
              {children}
            </MotiView>
          )}
      </ScrollView>
      {!carregando && pe}
      {acao && !pe && !carregando && (
        <PeDaTela semAbas={semAbas}>
          {antesDoBotao}
          <Botao cheio icone={acao.carregando ? undefined : acao.icone} texto={acao.carregando ? 'Salvando…' : acao.texto} onPress={acao.onPress} disabled={acao.disabled || acao.carregando} />
        </PeDaTela>
      )}
    </KeyboardAvoidingView>
  );
}

/** Faixa fixa embaixo da tela, onde ficam as ações de gravar. */
export function PeDaTela({ semAbas = false, children }: { semAbas?: boolean; children: ReactNode }) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.border, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 + (semAbas ? insets.bottom : 0), gap: 8 }}>
      {children}
    </View>
  );
}

/** Aparece quando algo mudou e ainda não foi gravado: diz o que falta e oferece descartar ou salvar. */
export function BarraSalvar({ texto, erro, salvando, salvar, descartar }: { texto: string; erro?: string; salvando: boolean; salvar: () => void; descartar: () => void }) {
  const { C } = useTema();
  return (
    <PeDaTela>
      <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 18, color: C.text2 }}>{texto}</Text>
      {!!erro && <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 18, color: C.redTexto }}>{erro}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao flex={1} texto="Descartar" onPress={descartar} disabled={salvando} />
        <Botao flex={1.6} cheio texto={salvando ? 'Salvando…' : 'Salvar'} onPress={salvar} disabled={salvando} />
      </View>
    </PeDaTela>
  );
}

/** Campos que andam juntos, num painel com título. */
export function Grupo({ titulo, apoio, acao, children }: { titulo?: string; apoio?: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <Painel>
      {titulo ? <TituloPainel titulo={titulo} apoio={apoio} acao={acao} /> : null}
      <View style={{ paddingHorizontal: 16, paddingTop: apoio ? 10 : titulo ? 4 : 16, paddingBottom: 16, gap: 16 }}>{children}</View>
    </Painel>
  );
}

/** Campo de texto com título. `apoio` explica embaixo; `erro` toma o lugar dele. */
export function Entrada({ titulo, obrigatorio = false, apoio, erro, flex, depois, ...campo }: Omit<TextInputProps, 'style'> & {
  titulo: string; obrigatorio?: boolean; apoio?: string; erro?: string; flex?: number; depois?: ReactNode;
}) {
  const { C } = useTema();
  return (
    <View style={{ flex }}>
      <Campo titulo={obrigatorio ? `${titulo} *` : titulo} depois={depois}>
        <CampoTexto accessibilityLabel={titulo} {...campo} />
      </Campo>
      {erro
        ? <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13, lineHeight: 18, color: C.redTexto, marginTop: 5 }}>{erro}</Text>
        : apoio ? <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3, marginTop: 5 }}>{apoio}</Text> : null}
    </View>
  );
}

/** Só a chave, para usar dentro de uma linha. */
export function Interruptor({ rotulo, valor, aoMudar, disabled = false }: { rotulo: string; valor: boolean; aoMudar: (v: boolean) => void; disabled?: boolean }) {
  const { C, escuro } = useTema();
  // No escuro a cor principal é clara demais para a bolinha branca: usa o tom do meio.
  return <Switch accessibilityLabel={rotulo} value={valor} onValueChange={aoMudar} disabled={disabled} thumbColor="#FFFFFF" trackColor={{ true: escuro ? '#8B6BE0' : C.accent, false: C.text4 }} />;
}

/** Liga e desliga, com o texto à esquerda. */
export function Alternar({ titulo, apoio, valor, aoMudar, disabled = false }: { titulo: string; apoio?: string; valor: boolean; aoMudar: (v: boolean) => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{titulo}</Text>
        {apoio ? <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3, marginTop: 1 }}>{apoio}</Text> : null}
      </View>
      <Interruptor rotulo={titulo} valor={valor} aoMudar={aoMudar} disabled={disabled} />
    </View>
  );
}

/** Tela inteira para quando não dá para abrir o formulário: sem permissão, não encontrado, erro. */
export function AvisoTela({ titulo, icone, texto, voltar, tentar, nome }: { titulo: string; icone: LucideIcon; texto: string; voltar: () => void; tentar?: () => void; nome?: string }) {
  const { C } = useTema();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopoFormulario titulo={titulo} rotulo={nome} voltar={voltar} />
      <Vazio icone={icone} titulo={texto} style={{ paddingTop: 56 }}
        acao={<View style={{ flexDirection: 'row', gap: 10 }}>
          {tentar && <Botao texto="Tentar de novo" onPress={tentar} />}
          <Botao texto="Voltar" onPress={voltar} />
        </View>} />
    </View>
  );
}
