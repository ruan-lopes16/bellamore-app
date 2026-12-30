import { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import {
  GRUPOS_UNIDADE, UNIDADES_PRODUTO, UNIDADES_PADRAO, normalizarUnidadesVisiveis,
} from '@shared/estoque';
import { Gaveta } from '@/components/Gaveta';
import { Botao, Campo, Opcoes } from '@/components/Pecas';


/**
 * Ajuste das unidades de medida que aparecem no cadastro de produto (mesma tela do web,
 * `estoque/UnidadesModal.tsx`). Grava pela função `onSalvar` (o `salvarUnidades` do
 * `useEstoque`, que usa `salvarUnidadesVisiveis` de shared). Produtos já cadastrados nunca mudam.
 * Não fecha durante o salvamento; Salvar fica desabilitado com nenhuma unidade ligada.
 */
export function UnidadesEstoqueModal({ visiveis, onClose, onSalvar, onSalvo }: {
  /** Unidades visíveis hoje (null = padrão). */
  visiveis: string[] | null;
  onClose: () => void;
  /** Grava e devolve a lista gravada; lança `Error` com mensagem em português. */
  onSalvar: (lista: string[]) => Promise<string[]>;
  onSalvo: (lista: string[]) => void;
}) {
  const [ligadas, setLigadas] = useState<string[]>(() => normalizarUnidadesVisiveis(visiveis ?? UNIDADES_PADRAO));
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);

  function alternar(chave: string) {
    if (salvandoRef.current) return;
    setLigadas(prev => prev.includes(chave) ? prev.filter(c => c !== chave) : [...prev, chave]);
  }

  function fechar() {
    if (salvandoRef.current) return;
    onClose();
  }

  async function salvar() {
    if (salvandoRef.current || ligadas.length === 0) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      const lista = await onSalvar(ligadas);
      salvandoRef.current = false;
      setSalvando(false);
      onSalvo(lista);
    } catch (e) {
      salvandoRef.current = false;
      setSalvando(false);
      Alert.alert('Não foi possível ajustar as unidades', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  const podeSalvar = ligadas.length > 0 && !salvando;

  return (
    <Gaveta titulo="Unidades de medida" apoio="Escolha as que aparecem ao cadastrar um produto." aoFechar={fechar} corpo={{ gap: 18 }}
      pe={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Botao texto="Restaurar padrão" onPress={() => { if (!salvandoRef.current) setLigadas(normalizarUnidadesVisiveis(UNIDADES_PADRAO)); }} disabled={salvando} />
          <Botao cheio flex={1} texto={salvando ? 'Salvando…' : 'Salvar'} onPress={salvar} disabled={!podeSalvar} />
        </View>
      }>
      {GRUPOS_UNIDADE.map(g => (
        <Campo key={g.key} titulo={g.label}>
          <Opcoes rotulo={g.label} opcoes={UNIDADES_PRODUTO.filter(u => u.grupo === g.key).map(u => ({ valor: u.key, rotulo: `${u.label} (${u.key})` }))}
            marcada={u => ligadas.includes(u)} aoEscolher={alternar} disabled={salvando} />
        </Campo>
      ))}
    </Gaveta>
  );
}
