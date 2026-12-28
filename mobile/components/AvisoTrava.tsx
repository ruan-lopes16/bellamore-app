import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTemaGlobal } from '@/lib/tema';
import { TEXTO_TRAVA_INDISPONIVEL } from '@shared/trava-sessao';

/** Aviso da trava de sessão sem internet: não bloqueia toques e some na próxima conferência certa. */
export function AvisoTrava() {
  const { C } = useTemaGlobal();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" accessibilityRole="alert"
      style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 72, zIndex: 800, alignItems: 'center' }}>
      <View style={{ backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 9 }}>
        <Text style={{ fontSize: 13, color: C.text2, textAlign: 'center' }}>{TEXTO_TRAVA_INDISPONIVEL}</Text>
      </View>
    </View>
  );
}
