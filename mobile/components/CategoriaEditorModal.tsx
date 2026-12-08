/**
 * Editor de UMA categoria de serviço (padrão do dono, 2026-12), igual ao do web: abre pelo lápis da
 * categoria (editar/excluir) ou por "+ Nova categoria" (criar). Nome único na empresa (inclusive
 * contra as 8 fixas), cor e ícone das paletas curadas; escrita só para gestora/dona (RLS); excluir
 * solta os serviços (on delete set null).
 */
import { useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { X, Trash2 } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { CategoriaIconCustom } from '@/components/CategoriaIcon';
import { CATEGORIA_PALETA, CATEGORIA_ICONES, CATEGORIA_LABEL, type CategoriaCustom } from '@shared/categorias';
import { useTema } from '@/lib/tema';

type Props = {
  empresaId: string;
  /** null = criar uma categoria nova. */
  categoria: CategoriaCustom | null;
  customs: CategoriaCustom[];
  /** Quantos serviços usam esta categoria (aviso ao excluir). */
  usos: number;
  onClose: () => void;
  onSalva: (c: CategoriaCustom, nova: boolean) => void;
  onExcluida: (id: string) => void;
};

export function CategoriaEditorModal({ empresaId, categoria, customs, usos, onClose, onSalva, onExcluida }: Props) {
  const { C } = useTema();
  const [nome,  setNome]  = useState(categoria?.nome ?? '');
  const [cor,   setCor]   = useState(categoria?.cor ?? CATEGORIA_PALETA[0].cor);
  const [icone, setIcone] = useState<string>(categoria?.icone ?? CATEGORIA_ICONES[0]);
  const [erro,  setErro]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  async function salvar() {
    const limpo = nome.trim();
    if (!limpo) { setErro('Dê um nome à categoria.'); return; }
    const usados = new Set([
      ...Object.values(CATEGORIA_LABEL).map((n) => n.toLowerCase()),
      ...customs.filter((c) => c.id !== categoria?.id).map((c) => c.nome.toLowerCase()),
    ]);
    if (usados.has(limpo.toLowerCase())) { setErro('Já existe uma categoria com esse nome.'); return; }
    setBusy(true); setErro('');
    const q = categoria
      ? supabase.from('categorias_servico').update({ nome: limpo, cor, icone }).eq('id', categoria.id).select('*').single()
      : supabase.from('categorias_servico').insert({ empresa_id: empresaId, nome: limpo, cor, icone }).select('*').single();
    const { data, error } = await q;
    setBusy(false);
    if (error) {
      setErro(error.message.includes('uniq') ? 'Já existe uma categoria com esse nome.' : 'Sem permissão (só gestora ou dona).');
      return;
    }
    onSalva(data as CategoriaCustom, !categoria);
  }

  async function excluir() {
    if (!categoria) return;
    setBusy(true); setErro('');
    const { data, error } = await supabase.from('categorias_servico').delete().eq('id', categoria.id).select('id');
    setBusy(false);
    if (error || !data || data.length === 0) { setErro('Sem permissão para excluir (só gestora ou dona).'); return; }
    onExcluida(categoria.id);
  }

  const rotuloSecao = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text2, textTransform: 'uppercase' as const, letterSpacing: 0.8, marginBottom: 6 };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%', paddingBottom: 32 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 20, color: C.text }}>
              {categoria ? 'Editar categoria' : 'Nova categoria'}
            </Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar"><X size={20} color={C.text3} /></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
            <View>
              <Text style={rotuloSecao}>Nome</Text>
              <TextInput value={nome} onChangeText={setNome} autoFocus placeholderTextColor={C.text4}
                style={{ backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, height: 44, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.text }} />
            </View>
            <View>
              <Text style={rotuloSecao}>Cor</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CATEGORIA_PALETA.map((p) => (
                  <TouchableOpacity key={p.cor} onPress={() => setCor(p.cor)} accessibilityLabel={`Cor ${p.cor}`}
                    style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: p.bg, borderWidth: 2, borderColor: cor === p.cor ? p.cor : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: p.cor }} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View>
              <Text style={rotuloSecao}>Ícone</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CATEGORIA_ICONES.map((n) => (
                  <TouchableOpacity key={n} onPress={() => setIcone(n)} accessibilityLabel={`Ícone ${n}`}
                    style={{ width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: icone === n ? cor : C.border, alignItems: 'center', justifyContent: 'center' }}>
                    <CategoriaIconCustom name={n} size={17} color={icone === n ? cor : C.text3} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {!!erro && <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto }}>{erro}</Text>}

            {categoria && (confirmarExclusao ? (
              <View style={{ backgroundColor: C.redSoft, borderRadius: 12, padding: 12, gap: 10 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto }}>
                  {usos > 0 ? `${usos} serviço(s) usam esta categoria e ficarão sem categoria.` : 'Excluir esta categoria?'}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity onPress={() => setConfirmarExclusao(false)}
                    style={{ flex: 1, height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text2 }}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={excluir} disabled={busy}
                    style={{ flex: 1, height: 38, borderRadius: 10, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: '#fff' }}>Excluir</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity onPress={() => setConfirmarExclusao(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
                <Trash2 size={14} color={C.redTexto} />
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.redTexto }}>Excluir categoria</Text>
              </TouchableOpacity>
            ))}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity onPress={onClose}
                style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text2 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={salvar} disabled={busy}
                style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>{busy ? 'Salvando...' : 'Salvar'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
