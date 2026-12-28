import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { TemaDoUsuario, useTema } from '@/lib/tema';
import { F, QuadroIcone, type Tom } from '@/components/Pecas';

/** Aviso que cobre a tela inteira ("Sem acesso", permissões que não carregaram), no tema da pessoa. */
export function AvisoDeAcesso({ icone, tom = 'marca', titulo, texto, acima, children }: {
  icone: LucideIcon;
  tom?: Tom;
  titulo: string;
  texto: string;
  /** Ordem de empilhamento: o erro das permissões cobre o "Sem acesso". */
  acima: number;
  /** Botões. */
  children: ReactNode;
}) {
  return <TemaDoUsuario><Conteudo {...{ icone, tom, titulo, texto, acima }}>{children}</Conteudo></TemaDoUsuario>;
}

function Conteudo({ icone, tom, titulo, texto, acima, children }: {
  icone: LucideIcon; tom: Tom; titulo: string; texto: string; acima: number; children: ReactNode;
}) {
  const { C } = useTema();
  return (
    <View accessibilityRole="alert"
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: acima,
        backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24,
      }}>
      <View style={{
        backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border,
        padding: 24, width: '100%', maxWidth: 420, alignItems: 'center',
      }}>
        <QuadroIcone icone={icone} tom={tom} />
        <Text style={{ fontFamily: F.forte, fontSize: 17, lineHeight: 23, color: C.text, marginTop: 14, textAlign: 'center' }}>{titulo}</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3, marginTop: 6, textAlign: 'center' }}>{texto}</Text>
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 20 }}>{children}</View>
      </View>
    </View>
  );
}
