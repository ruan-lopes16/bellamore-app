/**
 * @file LogoEmpresa.tsx
 * Logo do estúdio no topo do Dashboard / Início (padrão 2026-12, igual ao web): a logo enviada em
 * Configurações; sem logo, as iniciais do nome sobre o roxo da marca.
 */
import { View, Text, Image } from 'react-native';
import { useTema } from '@/lib/tema';

export function LogoEmpresa({ nome, logoUrl, tamanho = 40, claro = false, soLogo = false }: { nome: string; logoUrl: string | null | undefined; tamanho?: number; /** Sobre a faixa roxa: nome em branco. */ claro?: boolean; /** Só a imagem, sem o nome ao lado. */ soLogo?: boolean }) {
  const { C } = useTema();
  const iniciais = nome.trim().split(/\s+/).slice(0, 2).map(p => p[0] ?? '').join('').toUpperCase() || 'B';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, minWidth: 0 }}>
      {logoUrl ? (
        <Image source={{ uri: logoUrl }} accessibilityIgnoresInvertColors
          style={{ width: tamanho, height: tamanho, borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border }} />
      ) : (
        <View style={{ width: tamanho, height: tamanho, borderRadius: 12, backgroundColor: claro ? 'rgba(255,255,255,0.14)' : C.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: 'Schibsted_700Bold', fontSize: Math.round(tamanho * 0.4), color: claro ? '#FFFFFF' : C.sobre }}>{iniciais}</Text>
        </View>
      )}
      {!soLogo && <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: 'Schibsted_700Bold', fontSize: 14, color: claro ? '#FFFFFF' : C.text }}>{nome}</Text>}
    </View>
  );
}
