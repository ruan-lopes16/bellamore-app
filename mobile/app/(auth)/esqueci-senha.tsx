/** @file esqueci-senha.tsx Pede o link de redefinição de senha por e-mail (a senha nova é criada no web). */
import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { ArrowLeft, Mail } from 'lucide-react-native';
import { pedirLinkDeSenha } from '@shared/recuperar-senha';
import { IconeEntrada, Quadro, RodapeEntrada, TituloEntrada } from '@/components/entrada/Quadro';
import { Entrada } from '@/components/Formulario';
import { Botao, BotaoTexto, Erro, F } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario } from '@/lib/tema';

function EsqueciSenha() {
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [conferido, setConferido] = useState(false);
  const [erro, setErro] = useState('');
  const irParaLogin = () => router.replace('/(auth)/login');

  async function enviar() {
    if (!email.trim() || enviando) return;
    setErro(''); setEnviando(true);
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    const r = await pedirLinkDeSenha(supabase, email, `${apiUrl}/auth/callback?next=/redefinir-senha`);
    setEnviando(false);
    if (r.erro !== null) { setErro(r.erro); return; }
    setConferido(r.conferido);
    setEnviado(true);
  }

  if (enviado) {
    return (
      <Quadro key="enviado">
        <IconeEntrada icone={Mail} />
        <TituloEntrada titulo="Veja sua caixa de entrada" apoio={conferido
          ? <>Enviamos para <Text style={{ fontFamily: F.forte }}>{email.trim()}</Text> o link para redefinir sua senha. Ele chega em instantes.</>
          : <>Se <Text style={{ fontFamily: F.forte }}>{email.trim()}</Text> estiver cadastrado, você vai receber um e-mail com o link para redefinir sua senha em instantes.</>} />
        <Botao cheio texto="Voltar para o login" onPress={irParaLogin} />
        <Botao texto="Usar outro e-mail" onPress={() => setEnviado(false)} />
      </Quadro>
    );
  }
  return (
    <Quadro key="pedir">
      <TituloEntrada titulo="Vamos recuperar seu acesso" apoio="Informe seu e-mail e enviaremos um link de redefinição" />
      <Entrada titulo="E-mail" value={email} onChangeText={setEmail} placeholder="seu@email.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email"
        returnKeyType="send" onSubmitEditing={() => void enviar()} />
      {!!erro && <Erro texto={erro} />}
      <Botao cheio texto={enviando ? 'Enviando…' : 'Enviar link de redefinição'} onPress={() => void enviar()} disabled={enviando || !email.trim()} />
      <RodapeEntrada acao={<BotaoTexto icone={ArrowLeft} texto="Voltar para o login" onPress={irParaLogin} />} />
    </Quadro>
  );
}

export default comTemaDoUsuario(EsqueciSenha);
