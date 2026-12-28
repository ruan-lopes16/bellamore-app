/**
 * @file TopoAtendimento.tsx
 * Topo do detalhe do atendimento (gestão e profissional): quem é, quando é, a situação e os atalhos
 * de contato, na faixa roxa das outras telas. A situação aparece na etiqueta, não na cor do topo.
 */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { BotaoVoltar, FaixaTopo } from '@/components/CabecalhoTela';
import { F, QuadroIcone, Retrato, SeloSituacao } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';

export type AcaoRapida = { icone: LucideIcon; label: string; onPress: () => void };

export function TopoAtendimento({ nome, telefone, dia, horario, duracao, status, acoes, children }: {
  nome: string; telefone?: string | null;
  /** "Quinta-feira, 17 de dezembro" e "10:00 às 10:45". */
  dia: string; horario: string; duracao: string; status: string; acoes: AcaoRapida[]; children?: ReactNode;
}) {
  const { C } = useTema();
  return (
    <FaixaTopo semBusca marginBottom={14}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BotaoVoltar onPress={() => router.back()} />
        <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, color: C.faixaTexto2 }}>Atendimento</Text>
        <View><SeloSituacao status={status} /></View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 }}>
        <Retrato nome={nome} tamanho={58} claro />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 23, lineHeight: 28, letterSpacing: -0.5, color: '#FFFFFF' }}>{nome}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 14, color: '#CFC1E6', marginTop: 1 }}>{telefone || 'Sem telefone'}</Text>
        </View>
      </View>
      <Text style={{ fontFamily: F.normal, fontSize: 14, color: '#CFC1E6', marginTop: 16 }}>{dia}</Text>
      <Text style={{ fontFamily: F.semi, fontSize: 17, lineHeight: 24, color: '#FFFFFF' }}>
        {horario}<Text style={{ fontFamily: F.normal, fontSize: 14, color: '#CFC1E6' }}>, {duracao}</Text>
      </Text>
      {acoes.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          {acoes.map(a => (
            <Toque key={a.label} onPress={a.onPress} accessibilityRole="button"
              style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.13)' }}>
              <a.icone size={17} color="#FFFFFF" strokeWidth={2} />
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: '#FFFFFF' }}>{a.label}</Text>
            </Toque>
          ))}
        </View>
      )}
      {children}
    </FaixaTopo>
  );
}

/** Um dado do atendimento: ícone, o que é e o valor. */
export function DadoAtendimento({ icone, label, value, primeiro = false }: { icone: LucideIcon; label: string; value: ReactNode; primeiro?: boolean }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 16, borderTopWidth: primeiro ? 0 : 1, borderTopColor: C.linha }}>
      <QuadroIcone icone={icone} tamanho={36} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{label}</Text>
        {typeof value === 'string' ? <Text style={{ fontFamily: F.semi, fontSize: 15, lineHeight: 21, color: C.text }}>{value}</Text> : value}
      </View>
    </View>
  );
}

/** Como o atendimento terminou, numa linha. */
export function AvisoSituacao({ icone: Icone, titulo, texto, tom }: { icone: LucideIcon; titulo: string; texto: ReactNode; tom: 'verde' | 'rosa' | 'ambar' }) {
  const { C } = useTema();
  const [fundo, cor] = tom === 'verde' ? [C.greenSoft, C.greenTexto] : tom === 'rosa' ? [C.redSoft, C.redTexto] : [C.amberSoft, C.amberTexto];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 14, padding: 15, borderRadius: 16, backgroundColor: fundo }}>
      <Icone size={22} color={cor} strokeWidth={2.2} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.forte, fontSize: 15, color: cor }}>{titulo}</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text2, marginTop: 1 }}>{texto}</Text>
      </View>
    </View>
  );
}
