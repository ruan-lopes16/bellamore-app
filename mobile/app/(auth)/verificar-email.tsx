/** @file verificar-email.tsx "Confira seu e-mail", com o mesmo conteúdo do web (/verificar-email). */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { mensagemErroEntrada } from '@shared/erros-entrada';
import { IconeEntrada, Quadro, TituloEntrada } from '@/components/entrada/Quadro';
import { Botao, Erro, F, Nota } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';

const PASSOS = [
  'Abra o e-mail que enviamos',
  'Clique no link de confirmação',
  'Você será redirecionado para configurar seu estúdio',
];

function VerificarEmail() {
  const { C } = useTema();
  const email = useLocalSearchParams<{ email?: string }>().email ?? '';
  const [reenviando, setReenviando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  async function reenviar() {
    if (reenviando) return;
    if (!email) { setAviso({ ok: false, texto: 'Volte e faça o cadastro novamente.' }); return; }
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    if (!apiUrl) { setAviso({ ok: false, texto: 'App sem URL da API configurada (EXPO_PUBLIC_API_URL). Avise o suporte.' }); return; }
    setAviso(null); setReenviando(true);
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${apiUrl}/auth/callback` },
    });
    setReenviando(false);
    setAviso(error
      ? { ok: false, texto: mensagemErroEntrada(error, 'reenviar o e-mail') }
      : { ok: true, texto: 'Reenviamos o e-mail de confirmação. Verifique também a pasta de spam.' });
  }

  return (
    <Quadro>
      <IconeEntrada icone={MailCheck} />
      <TituloEntrada titulo="Confira seu e-mail" apoio={<>Enviamos um link de confirmação para <Text style={{ fontFamily: F.forte }}>{email || 'seu e-mail'}</Text>.</>} />
      <View style={{ gap: 12, marginBottom: 6 }}>
        {PASSOS.map((passo, i) => (
          <View key={passo} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primarySoft }}>
              <Text style={{ fontFamily: F.forte, fontSize: 13, color: C.primaryTexto }}>{i + 1}</Text>
            </View>
            <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 15, lineHeight: 22, color: C.text }}>{passo}</Text>
          </View>
        ))}
      </View>
      <Botao cheio texto="Já confirmei, entrar" onPress={() => router.replace('/(auth)/login')} />
      <Botao texto={reenviando ? 'Reenviando…' : 'Reenviar e-mail'} onPress={() => void reenviar()} disabled={reenviando} />
      {aviso && (aviso.ok ? <Nota tom="verde" icone={MailCheck} texto={aviso.texto} /> : <Erro texto={aviso.texto} />)}
      <Text style={{ textAlign: 'center', fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Não recebeu? Verifique a pasta de spam.</Text>
    </Quadro>
  );
}

export default comTemaDoUsuario(VerificarEmail);
