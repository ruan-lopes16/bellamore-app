/**
 * Fonte única do app: Schibsted Grotesk, a mesma do web (`web/app/fonts/schibsted-grotesk.woff2`).
 * O celular não usa a fonte variável, então cada peso é um arquivo em `assets/fonts` (licença OFL
 * na mesma pasta). A carga acontece uma vez, na raiz: as telas só citam o nome do peso.
 */
import { useFonts } from 'expo-font';

export const FONTE = {
  normal: 'Schibsted_400Regular',
  media: 'Schibsted_500Medium',
  forte: 'Schibsted_600SemiBold',
  titulo: 'Schibsted_700Bold',
} as const;

/** `true` quando dá para desenhar: fonte pronta, ou falha na leitura (o app abre com a do aparelho). */
export function useFonteDoApp(): boolean {
  const [pronta, erro] = useFonts({
    Schibsted_400Regular: require('../assets/fonts/SchibstedGrotesk-Regular.ttf'),
    Schibsted_500Medium: require('../assets/fonts/SchibstedGrotesk-Medium.ttf'),
    Schibsted_600SemiBold: require('../assets/fonts/SchibstedGrotesk-SemiBold.ttf'),
    Schibsted_700Bold: require('../assets/fonts/SchibstedGrotesk-Bold.ttf'),
  });
  return pronta || !!erro;
}
