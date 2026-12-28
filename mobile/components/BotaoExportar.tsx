import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Platform } from 'react-native';
import { Download } from 'lucide-react-native';
import type { DefinicaoExportacao } from '@shared/exportacao/tipos';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';
import { exportarExcel, exportarPdf } from '@/lib/exportar';
import { useNaFaixa } from '@/components/CabecalhoTela';

/**
 * Ícone de Download do cabeçalho: pergunta Excel ou PDF, gera com o que a tela
 * mostra (getLinhas) e abre o compartilhar. `definicao` nula esconde o botão.
 */
export function BotaoExportar<T>({ definicao, getLinhas, cor, disabled = false, redondo = false }: {
  definicao: DefinicaoExportacao<T> | null;
  getLinhas: () => T[];
  /** Cor do ícone; sem ela, usa o texto secundário do tema. */
  cor?: string;
  /** Desliga o botão enquanto a carga dos dados exportados está com erro ou carregando. */
  disabled?: boolean;
  /** Botão do topo, no mesmo formato do olho. */
  redondo?: boolean;
}) {
  const { C } = useTema();
  // Na faixa roxa do topo: fundo translúcido e ícone branco, como o olho.
  const faixa = useNaFaixa();
  const corIcone = faixa ? '#FFFFFF' : (cor ?? C.text3);
  const [gerando, setGerando] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  if (!definicao) return null;

  async function gerar(tipo: 'Excel' | 'PDF') {
    setGerando(true);
    try {
      if (tipo === 'Excel') await exportarExcel(definicao!, getLinhas());
      else await exportarPdf(definicao!, getLinhas());
    } catch {
      Alert.alert('Exportar', 'Não foi possível montar a exportação.');
    } finally {
      setGerando(false);
    }
  }

  function escolher() {
    if (gerando || escolhendo || disabled) return;
    setEscolhendo(true);
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Cancelar', 'Excel', 'PDF'], cancelButtonIndex: 0, title: 'Exportar' },
        i => { setEscolhendo(false); if (i === 1) gerar('Excel'); if (i === 2) gerar('PDF'); },
      );
    } else {
      Alert.alert('Exportar', 'Escolha o formato', [
        { text: 'Cancelar', style: 'cancel', onPress: () => setEscolhendo(false) },
        { text: 'Excel', onPress: () => { setEscolhendo(false); gerar('Excel'); } },
        { text: 'PDF', onPress: () => { setEscolhendo(false); gerar('PDF'); } },
      ], { cancelable: true, onDismiss: () => setEscolhendo(false) });
    }
  }

  return (
    <Toque onPress={escolher} disabled={gerando || disabled} accessibilityLabel="Exportar"
      style={redondo
        ? { width: 42, height: 42, borderRadius: 12, borderWidth: faixa ? 0 : 1, borderColor: faixa ? 'transparent' : C.border, backgroundColor: faixa ? 'rgba(255,255,255,0.13)' : C.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }
        : { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      {gerando ? <ActivityIndicator size="small" color={corIcone} /> : <Download size={19} color={corIcone} strokeWidth={1.8} />}
    </Toque>
  );
}
