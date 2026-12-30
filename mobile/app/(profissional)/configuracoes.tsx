/**
 * @file (profissional)/configuracoes.tsx
 * Ajustes da profissional: a própria conta, os avisos deste celular e a aparência, em três abas, mais
 * a troca de empresa (só com 2+ vínculos). Nada de dados da empresa, horários ou taxas: isso é da
 * gestão. `?aba=notificacoes` abre direto nos avisos.
 */
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Bell, Palette, User } from 'lucide-react-native';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { temAlteracoes } from '@shared/configuracoes-empresa';
import { mensagemErroBanco } from '@shared/erros';
import { maskPhone } from '@shared/mascaras';
import { AbasFaixa, CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
import { BarraSalvar, Grupo } from '@/components/Formulario';
import { AvisoCurto, type AvisoDaTela } from '@/components/Pecas';
import { SeletorEmpresa } from '@/components/SeletorEmpresa';
import { CardNotificacoesCelular } from '@/components/configuracoes/CardNotificacoesCelular';
import { MinhaConta, type CamposPerfil } from '@/components/configuracoes/MinhaConta';
import { SeletorModoTema } from '@/components/configuracoes/SeletorModoTema';

const ABAS = [
  { key: 'perfil', label: 'Meu perfil', icone: User },
  { key: 'notificacoes', label: 'Notificações', icone: Bell },
  { key: 'aparencia', label: 'Aparência', icone: Palette },
];
const abaValida = (a?: string) => ABAS.find(x => x.key === a)?.key;

function ConfiguracoesProfissional() {
  const { C } = useTema();
  const user = useAuthStore(s => s.user);
  const params = useLocalSearchParams<{ aba?: string }>();
  const [aba, setAba] = useState(abaValida(params.aba) ?? 'perfil');
  useEffect(() => { const a = abaValida(params.aba); if (a) setAba(a); }, [params.aba]);

  const [perfil, setPerfil] = useState<CamposPerfil>({ nome: user?.nome ?? '', telefone: maskPhone(user?.telefone ?? '') });
  const [salvoPerfil, setSalvoPerfil] = useState<CamposPerfil>(perfil);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);

  // Nome e telefone (e-mail e senha têm o próprio caminho; as preferências de aviso salvam na hora).
  async function salvar() {
    if (!user || salvando) return;
    const enviado = perfil;
    if (!enviado.nome.trim()) { setErro('Informe o seu nome.'); return; }
    setErro(''); setSalvando(true);
    const { data, error } = await supabase.from('users').update({
      nome:     enviado.nome.trim(),
      telefone: enviado.telefone.trim() || null,
    }).eq('id', user.id).select('id');
    setSalvando(false);
    if (error || !data || data.length === 0) {
      setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar o perfil'));
      return;
    }
    const atual = useAuthStore.getState().user;
    if (atual) useAuthStore.setState({ user: { ...atual, nome: enviado.nome.trim(), telefone: enviado.telefone.trim() || undefined } });
    setSalvoPerfil(enviado);
    setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto: 'Perfil atualizado!' }));
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
        <FaixaTopo>
          <CabecalhoTela titulo="Ajustes" apoio="Sua conta, seus avisos e a aparência do app" semOlho />
          <AbasFaixa tabs={ABAS} active={aba} onChange={setAba} />
        </FaixaTopo>
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {aba === 'perfil' && (
            <>
              {/* Trocar de empresa (só com 2+ vínculos) */}
              <SeletorEmpresa />
              <MinhaConta perfil={perfil} papel="Profissional" mudar={p => { setErro(''); setAviso(null); setPerfil(a => ({ ...a, ...p })); }} />
            </>
          )}
          {aba === 'notificacoes' && <CardNotificacoesCelular />}
          {aba === 'aparencia' && <Grupo titulo="Tema"><SeletorModoTema /></Grupo>}
        </View>
      </ScrollView>
      {temAlteracoes(salvoPerfil, perfil) && (
        <BarraSalvar texto="Falta salvar: Meu perfil." erro={erro} salvando={salvando} salvar={() => void salvar()} descartar={() => { setErro(''); setPerfil(salvoPerfil); }} />
      )}
      <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />
    </KeyboardAvoidingView>
  );
}

export default comTemaDoUsuario(ConfiguracoesProfissional);
