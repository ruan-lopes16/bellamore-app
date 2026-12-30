/**
 * @file CampoSenha.tsx
 * Campo de senha com o olho para conferir o que foi digitado, e as barras de força da senha nova.
 */
import { useState } from 'react';
import { Text, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { forcaSenha } from '@shared/senha';
import { Toque } from '@/components/Toque';
import { Campo, CampoTexto, F } from '@/components/Pecas';
import { useTema } from '@/lib/tema';

export function CampoSenha({ titulo, ...campo }: Omit<TextInputProps, 'style' | 'secureTextEntry'> & { titulo: string }) {
  const { C } = useTema();
  const [ver, setVer] = useState(false);
  const Icone = ver ? EyeOff : Eye;
  return (
    <Campo titulo={titulo}>
      <View style={{ justifyContent: 'center' }}>
        <CampoTexto accessibilityLabel={titulo} autoCapitalize="none" autoCorrect={false} secureTextEntry={!ver} recuo={50} {...campo} />
        <Toque onPress={() => setVer(v => !v)} accessibilityRole="button" accessibilityLabel={`${ver ? 'Esconder' : 'Mostrar'} ${titulo.toLowerCase()}`}
          style={{ position: 'absolute', right: 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icone size={18} color={C.text3} strokeWidth={2} />
        </Toque>
      </View>
    </Campo>
  );
}

/** Quatro barras e uma palavra: ajuda a escolher, não bloqueia (a regra é `validarNovaSenha`). */
export function ForcaDaSenha({ senha }: { senha: string }) {
  const { C } = useTema();
  const { nivel, texto } = forcaSenha(senha);
  const cor = nivel <= 1 ? C.rose : nivel === 2 ? C.amberTexto : C.greenTexto;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      {[1, 2, 3, 4].map(n => <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= nivel ? cor : C.trilho }} />)}
      <Text accessibilityLiveRegion="polite" style={{ minWidth: 76, textAlign: 'right', fontFamily: F.semi, fontSize: 13, color: nivel ? cor : C.text3 }}>{texto}</Text>
    </View>
  );
}
