/**
 * Trocar e-mail de login (Configurações, todos os papéis). Igual ao web: `updateUser({ email })` e o
 * aviso de confirmação; o e-mail só muda depois do link.
 */
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { AtSign, ChevronRight, Mail } from 'lucide-react-native';
import { MENSAGEM_EMAIL_CONFIRMACAO, validarTrocaEmail } from '@shared/configuracoes-empresa';
import { Entrada } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { Botao, Erro, F, Linha, Nota, QuadroIcone } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';

export function TrocarEmail() {
  const { C } = useTema();
  const [atual, setAtual] = useState<string | null>(null);
  const [pendente, setPendente] = useState('');
  const [aberto, setAberto] = useState(false);
  const [novo, setNovo] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    supabase.auth.getUser()
      .then(({ data, error }) => {
        if (error || !data.user) { setAtual(''); return; }
        setAtual(data.user.email ?? '');
        setPendente(data.user.new_email ?? '');
      })
      .catch(() => setAtual(''));
  }, []);

  function fechar() {
    if (enviando) return;
    setAberto(false); setNovo(''); setConfirmacao('');
    setMsg(m => (m?.ok ? m : null));
  }

  async function enviar() {
    setMsg(null);
    const erro = validarTrocaEmail(novo, confirmacao, atual ?? '');
    if (erro) { setMsg({ ok: false, texto: erro }); return; }
    setEnviando(true);
    const email = novo.trim().toLowerCase();
    const { error } = await supabase.auth.updateUser({ email });
    setEnviando(false);
    if (error) {
      setMsg({ ok: false, texto: /already|registered|exists/i.test(error.message)
        ? 'Este e-mail já está em uso.'
        : 'Não foi possível pedir a troca de e-mail. Tente de novo.' });
      return;
    }
    setPendente(email);
    setAberto(false); setNovo(''); setConfirmacao('');
    setMsg({ ok: true, texto: MENSAGEM_EMAIL_CONFIRMACAO });
  }

  return (
    <>
      <Linha primeira antes={<QuadroIcone icone={AtSign} tom="neutro" />} titulo="Alterar e-mail" apoio={atual === null ? '…' : atual || '—'}
        depois={<ChevronRight size={18} color={C.text4} strokeWidth={2} />} onPress={() => { setMsg(null); setAberto(true); }}>
        {!!pendente && pendente !== atual && (
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 19, color: C.amberTexto }}>
            {msg?.ok ? `${msg.texto} ` : ''}Aguardando confirmação de {pendente}.
          </Text>
        )}
      </Linha>
      <Gaveta visivel={aberto} titulo="Alterar e-mail" apoio={atual ? `E-mail atual: ${atual}` : undefined} aoFechar={fechar}
        pe={<Botao cheio icone={enviando ? undefined : Mail} texto={enviando ? 'Enviando…' : 'Enviar link'} onPress={() => void enviar()} disabled={enviando || !novo || !confirmacao} />}>
        <Entrada titulo="Novo e-mail" value={novo} onChangeText={setNovo} placeholder="novo@email.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
        <Entrada titulo="Confirme o novo e-mail" value={confirmacao} onChangeText={setConfirmacao} placeholder="novo@email.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
        {msg && !msg.ok && <Erro texto={msg.texto} />}
        <Nota tom="neutro" icone={Mail} texto="Enviamos um link para o novo endereço. O e-mail atual só é substituído depois que você tocar nele." />
      </Gaveta>
    </>
  );
}
