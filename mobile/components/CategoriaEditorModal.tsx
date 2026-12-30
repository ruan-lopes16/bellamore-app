/**
 * Editor de UMA categoria de serviço, igual ao do web: abre pelo lápis da categoria (editar/excluir) ou
 * por "Nova categoria" (criar). Todas são da empresa. Nome único, cor e ícone das paletas prontas; só
 * quem gerencia serviços grava (RLS). Categoria com serviços não sai: a tela diz quantos são.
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
import { CATEGORIA_PALETA, ICONES_CATEGORIA, nomeDeCategoriaRepetido, type CategoriaCustom } from '@shared/categorias';
import { excluirCategoria, motivoParaNaoExcluir, salvarCategoria } from '@shared/categorias-consultas';
import { useTema } from '@/lib/tema';

type Props = {
  empresaId: string;
  /** null = criar uma categoria nova. */
  categoria: CategoriaCustom | null;
  customs: CategoriaCustom[];
  /** Quantos serviços usam esta categoria (com algum, não dá para excluir). */
  usos: number;
  onClose: () => void;
  onSalva: (c: CategoriaCustom, nova: boolean) => void;
  onExcluida: (id: string) => void;
};

export function CategoriaEditorModal({ empresaId, categoria, customs, usos, onClose, onSalva, onExcluida }: Props) {
  const { C, escuro } = useTema();
  const [nome,  setNome]  = useState(categoria?.nome ?? '');
  const [cor,   setCor]   = useState(categoria?.cor ?? CATEGORIA_PALETA[0].cor);
  const [icone, setIcone] = useState<string>(categoria?.icone ?? ICONES_CATEGORIA[0]);
  const [erro,  setErro]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  async function salvar() {
    if (!nome.trim()) { setErro('Dê um nome à categoria.'); return; }
    if (nomeDeCategoriaRepetido(nome, customs, categoria?.id)) { setErro('Já existe uma categoria com esse nome.'); return; }
    setBusy(true); setErro('');
    try {
      onSalva(await salvarCategoria(supabase, empresaId, { id: categoria?.id, nome, cor, icone }), !categoria);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a categoria.');
    }
    setBusy(false);
  }

  async function excluir() {
    if (!categoria) return;
    setBusy(true); setErro('');
    try {
      await excluirCategoria(supabase, empresaId, categoria.id);
      onExcluida(categoria.id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir a categoria.');
    }
    setBusy(false);
  }

  const motivo = motivoParaNaoExcluir(usos);
  if (confirmarExclusao && categoria) {
    return (
      <Gaveta titulo={motivo ? 'Não dá para excluir' : 'Excluir categoria?'} apoio={categoria.nome} aoFechar={onClose}
        pe={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Botao flex={1} texto={motivo ? 'Voltar' : 'Cancelar'} onPress={() => setConfirmarExclusao(false)} disabled={busy} />
            {!motivo && <Botao flex={1} perigo icone={Trash2} texto={busy ? 'Excluindo…' : 'Excluir'} onPress={excluir} disabled={busy} />}
          </View>
        }>
        <Erro texto={motivo ?? 'Nenhum serviço usa esta categoria.'} />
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
          {ICONES_CATEGORIA.map((n) => (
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
