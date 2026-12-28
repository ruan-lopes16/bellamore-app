/** Categoria do serviço: as 8 fixas, as da empresa e "Nova", que abre o mesmo editor da tela de Serviços. */
import { useState } from 'react';
import { View, Text } from 'react-native';
import { Plus } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { CategoriaEditorModal } from '@/components/CategoriaEditorModal';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { F } from '@/components/Pecas';
import { pontoNoTema } from '@/lib/cores';
import { ALL_CATEGORIAS, CATEGORIA_LABEL, CATEGORIA_COR, type CategoriaCustom, type CategoriaServico } from '@shared/categorias';
import { useTema } from '@/lib/tema';

type Props = {
  empresaId: string;
  customs: CategoriaCustom[];
  categoria: string | null;
  categoriaId: string | null;
  onSelect: (categoria: string | null, categoriaId: string | null) => void;
  onCustomCriada: (c: CategoriaCustom) => void;
};

export function CategoriaPicker({ empresaId, customs, categoria, categoriaId, onSelect, onCustomCriada }: Props) {
  const { C, escuro } = useTema();
  const [criando, setCriando] = useState(false);

  const opcao = (chave: string, nome: string, on: boolean, icone: (cor: string) => React.ReactNode, cor: string, onPress: () => void) => (
    <Toque key={chave} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, borderRadius: 20, borderWidth: 1, borderColor: on ? C.accent : C.border, backgroundColor: on ? C.primarySoft : C.surface }}>
      {icone(pontoNoTema(cor, escuro))}
      <Text style={{ fontFamily: on ? F.forte : F.medio, fontSize: 14, color: on ? C.primaryTexto : C.text2 }}>{nome}</Text>
    </Toque>
  );

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {ALL_CATEGORIAS.map((k: CategoriaServico) => opcao(k, CATEGORIA_LABEL[k], categoria === k && !categoriaId,
        cor => <CategoriaIcon categoria={k} size={16} color={cor} />, CATEGORIA_COR[k], () => onSelect(k, null)))}
      {customs.map(c => opcao(c.id, c.nome, categoriaId === c.id,
        cor => <CategoriaIconCustom name={c.icone} size={16} color={cor} />, c.cor, () => onSelect(null, c.id)))}
      <Toque onPress={() => setCriando(true)} accessibilityRole="button" accessibilityLabel="Nova categoria"
        style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderRadius: 20, borderWidth: 1, borderColor: C.text4, borderStyle: 'dashed' }}>
        <Plus size={15} color={C.accent} strokeWidth={2.4} />
        <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent }}>Nova</Text>
      </Toque>
      {criando && (
        <CategoriaEditorModal empresaId={empresaId} categoria={null} customs={customs} usos={0} onClose={() => setCriando(false)} onExcluida={() => setCriando(false)}
          onSalva={c => { setCriando(false); onCustomCriada(c); onSelect(null, c.id); }} />
      )}
    </View>
  );
}
