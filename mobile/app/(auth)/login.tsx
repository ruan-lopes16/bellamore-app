/** @file login.tsx Entrar no app. Quem redireciona depois é o layout raiz (`onAuthStateChange`). */
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { emailNaoConfirmado, mensagemErroEntrada } from '@shared/erros-entrada';
import { CampoSenha } from '@/components/CampoSenha';
import { Quadro, RodapeEntrada, TituloEntrada } from '@/components/entrada/Quadro';
import { Entrada } from '@/components/Formulario';
import { Botao, BotaoTexto, Erro } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario } from '@/lib/tema';

function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [semConfirmar, setSemConfirmar] = useState(false);
  const [entrando, setEntrando] = useState(false);

  async function entrar() {
    if (entrando) return;
    setSemConfirmar(false);
    if (!email.trim() || !senha) { setErro('Preencha e-mail e senha.'); return; }
    setErro(''); setEntrando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEntrando(false);
    if (!error) return;
    setErro(mensagemErroEntrada(error, 'entrar'));
    setSemConfirmar(emailNaoConfirmado(error));
  }

  return (
    <Quadro>
      <TituloEntrada titulo="Que bom ter você de volta" apoio="Acesse sua conta para continuar" />
      <Entrada titulo="E-mail" value={email} onChangeText={setEmail} placeholder="seu@email.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
        autoComplete="email" textContentType="username" />
      <CampoSenha titulo="Senha" value={senha} onChangeText={setSenha} autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={() => void entrar()} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: -8 }}>
        <BotaoTexto texto="Esqueci minha senha" onPress={() => router.push('/(auth)/esqueci-senha')} />
      </View>
      {!!erro && <Erro texto={erro} />}
      {semConfirmar && <Botao texto="Reenviar o e-mail" onPress={() => router.push({ pathname: '/(auth)/verificar-email', params: { email: email.trim() } } as never)} />}
      <Botao cheio texto={entrando ? 'Entrando…' : 'Entrar'} onPress={() => void entrar()} disabled={entrando} />
      <RodapeEntrada texto="Não tem conta?" acao="Cadastre-se" onPress={() => router.push('/(auth)/register')} />
    </Quadro>
  );
}

export default comTemaDoUsuario(Login);
