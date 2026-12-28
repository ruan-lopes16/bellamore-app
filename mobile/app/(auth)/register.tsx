/** @file register.tsx Criar conta. O perfil em `users` nasce no banco (trigger `handle_new_user`). */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { mensagemErroEntrada } from '@shared/erros-entrada';
import { validarSenhaMinima } from '@shared/senha';
import { CampoSenha, ForcaDaSenha } from '@/components/CampoSenha';
import { Quadro, RodapeEntrada, TituloEntrada } from '@/components/entrada/Quadro';
import { Entrada } from '@/components/Formulario';
import { Botao, Erro, F } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';

function Register() {
  const { C } = useTema();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro] = useState('');
  const [criando, setCriando] = useState(false);
  // Só avisa quando o que foi digitado já não tem como virar a senha: no meio da digitação, silêncio.
  const diferentes = !senha.startsWith(confirmar);

  async function cadastrar() {
    if (criando) return;
    if (!nome.trim() || !email.trim() || !senha) { setErro('Preencha nome, e-mail e senha.'); return; }
    const erroSenha = validarSenhaMinima(senha);
    if (erroSenha) { setErro(erroSenha); return; }
    if (senha !== confirmar) { setErro('As senhas não coincidem.'); return; }
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    if (!apiUrl) { setErro('App sem URL da API configurada (EXPO_PUBLIC_API_URL). Avise o suporte.'); return; }

    setErro(''); setCriando(true);
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password: senha,
      options: {
        data: { nome: nome.trim() },
        emailRedirectTo: `${apiUrl}/auth/callback`,
      },
    });
    setCriando(false);
    if (error) { setErro(mensagemErroEntrada(error, 'criar a conta')); return; }
    router.replace({ pathname: '/(auth)/verificar-email', params: { email: email.trim() } } as never);
  }

  return (
    <Quadro>
      <TituloEntrada titulo="Crie sua conta" apoio="Acesso mediante convite do administrador" />
      <Entrada titulo="Nome completo" value={nome} onChangeText={setNome} placeholder="Seu nome" autoCapitalize="words" autoComplete="name" />
      <Entrada titulo="E-mail" value={email} onChangeText={setEmail} placeholder="seu@email.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      <View style={{ gap: 10 }}>
        <CampoSenha titulo="Senha" value={senha} onChangeText={setSenha} autoComplete="new-password" textContentType="newPassword" />
        <ForcaDaSenha senha={senha} />
      </View>
      <View>
        <CampoSenha titulo="Confirmar senha" value={confirmar} onChangeText={setConfirmar} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={() => void cadastrar()} />
        {diferentes && <Text accessibilityLiveRegion="polite" style={{ marginTop: 5, fontFamily: F.semi, fontSize: 13, color: C.redTexto }}>As senhas não coincidem</Text>}
      </View>
      {!!erro && <Erro texto={erro} />}
      <Botao cheio texto={criando ? 'Criando conta…' : 'Criar conta'} onPress={() => void cadastrar()} disabled={criando} />
      <RodapeEntrada texto="Já tem conta?" acao="Entrar" onPress={() => router.replace('/(auth)/login')} />
    </Quadro>
  );
}

export default comTemaDoUsuario(Register);
