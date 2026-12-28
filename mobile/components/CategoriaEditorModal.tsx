/**
 * Editor de UMA categoria de serviço (padrão do dono, 2026-12), igual ao do web: abre pelo lápis da
 * categoria (editar/excluir) ou por "+ Nova categoria" (criar). Nome único na empresa (inclusive
 * contra as 8 fixas), cor e ícone das paletas curadas; escrita só para gestora/dona (RLS); excluir
 * solta os serviços (on delete set null).
 */
import { useState } from 'react';
import { View } from 'react-native';
import { Check, Trash2 } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { Entrada } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { Botao, Campo, Erro } from '@/components/Pecas';
import { pontoNoTema } from '@/lib/cores';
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
  const { C, escuro } = useTema();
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

  if (confirmarExclusao && categoria) {
    return (
      <Gaveta titulo="Excluir categoria?" apoio={categoria.nome} aoFechar={onClose}
        pe={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Botao flex={1} texto="Cancelar" onPress={() => setConfirmarExclusao(false)} disabled={busy} />
            <Botao flex={1} perigo icone={Trash2} texto={busy ? 'Excluindo…' : 'Excluir'} onPress={excluir} disabled={busy} />
          </View>
        }>
        <Erro texto={usos > 0 ? `${usos} ${usos === 1 ? 'serviço usa' : 'serviços usam'} esta categoria e ${usos === 1 ? 'ficará' : 'ficarão'} sem categoria.` : 'Nenhum serviço usa esta categoria.'} />
        {!!erro && <Erro texto={erro} />}
      </Gaveta>
    );
  }

  return (
    <Gaveta titulo={categoria ? 'Editar categoria' : 'Nova categoria'} apoio={categoria?.nome} aoFechar={onClose} corpo={{ gap: 18 }}
      pe={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {categoria && <Botao perigo icone={Trash2} texto="Excluir" rotulo="Excluir categoria" onPress={() => { setErro(''); setConfirmarExclusao(true); }} disabled={busy} />}
          <Botao flex={1} cheio texto={busy ? 'Salvando…' : 'Salvar'} onPress={salvar} disabled={busy} />
        </View>
      }>
      <Entrada titulo="Nome" value={nome} onChangeText={setNome} autoFocus={!categoria} placeholder="Ex.: Massagem" autoCapitalize="sentences" />
      <Campo titulo="Cor">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {CATEGORIA_PALETA.map((p) => (
            <Toque key={p.cor} onPress={() => setCor(p.cor)} accessibilityRole="button" accessibilityLabel={`Cor ${p.cor}`} accessibilityState={{ selected: cor === p.cor }}
              style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: cor === p.cor ? pontoNoTema(p.cor, escuro) : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: pontoNoTema(p.cor, escuro), alignItems: 'center', justifyContent: 'center' }}>
                {cor === p.cor && <Check size={17} color={escuro ? '#17101F' : '#FFFFFF'} strokeWidth={3} />}
              </View>
            </Toque>
          ))}
        </View>
      </Campo>
      <Campo titulo="Ícone">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATEGORIA_ICONES.map((n) => (
            <Toque key={n} onPress={() => setIcone(n)} accessibilityRole="button" accessibilityLabel={`Ícone ${n}`} accessibilityState={{ selected: icone === n }}
              style={{ width: 46, height: 46, borderRadius: 12, borderWidth: 1, borderColor: icone === n ? C.accent : C.border, backgroundColor: icone === n ? C.primarySoft : C.surface, alignItems: 'center', justifyContent: 'center' }}>
              <CategoriaIconCustom name={n} size={19} color={icone === n ? pontoNoTema(cor, escuro) : C.text3} />
            </Toque>
          ))}
        </View>
      </Campo>
      {!!erro && <Erro texto={erro} />}
    </Gaveta>
  );
}
