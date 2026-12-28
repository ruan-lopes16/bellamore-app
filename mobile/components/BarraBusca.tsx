/**
 * Barra de busca padrão das telas do app (mesmo visual do campo de Clientes): lupa à esquerda e
 * "x" para limpar. A comparação (sem acento/maiúscula) fica em `@shared/busca`, igual ao web.
 * Segue o tema da tela (`useTema`): telas não migradas saem claras.
 */
import { Pressable, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { useTema } from '@/lib/tema';

export function BarraBusca({ valor, onChange, placeholder, style }: {
  valor: string;
  onChange: (v: string) => void;
  placeholder: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { C } = useTema();
  return (
    <View style={[{ position: 'relative' }, style]}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 13, top: 0, bottom: 0, justifyContent: 'center', zIndex: 1 }}>
        <Search size={18} color={C.text3} strokeWidth={1.9} />
      </View>
      <TextInput
        value={valor}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.text4}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        returnKeyType="search"
        style={{
          backgroundColor: C.surface,
          borderWidth: 1, borderColor: C.border,
          borderRadius: 12, minHeight: 44, paddingVertical: 9,
          paddingLeft: 40, paddingRight: 40,
          fontFamily: 'Schibsted_400Regular',
          fontSize: 15, color: C.text,
        }}
      />
      {valor.length > 0 && (
        <Pressable onPress={() => onChange('')} accessibilityLabel="Limpar busca" hitSlop={10}
          style={{ position: 'absolute', right: 10, top: 0, bottom: 0, justifyContent: 'center' }}>
          <X size={17} color={C.text3} strokeWidth={2} />
        </Pressable>
      )}
    </View>
  );
}
