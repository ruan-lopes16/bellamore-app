/** Trocar a senha de quem está na conta: nova e confirmação (o Supabase não pede a atual). Igual ao web. */
import { useState } from 'react';
import { Text } from 'react-native';
import { Check, ChevronRight, KeyRound } from 'lucide-react-native';
import { SENHA_MINIMA, validarNovaSenha } from '@shared/senha';
import { CampoSenha, ForcaDaSenha } from '@/components/CampoSenha';
import { Gaveta } from '@/components/Gaveta';
import { Botao, Erro, F, Linha, QuadroIcone, Selo } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';

export function TrocarSenha() {
  const { C } = useTema();
  const [aberto, setAberto] = useState(false);
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmaSenha, setConfirmaSenha] = useState('');
  const [trocando, setTrocando] = useState(false);
  const [erro, setErro] = useState('');
  const [trocada, setTrocada] = useState(false);
  const igual = novaSenha.length >= SENHA_MINIMA && novaSenha === confirmaSenha;

  function fechar() {
    if (trocando) return;
    setAberto(false); setNovaSenha(''); setConfirmaSenha(''); setErro('');
  }

  async function trocar() {
    const invalida = validarNovaSenha(novaSenha, confirmaSenha);
    if (invalida) { setErro(invalida); return; }
    setErro(''); setTrocando(true);
    const { error } = await supabase.auth.updateUser({ password: novaSenha });
    setTrocando(false);
    if (error) {
      setErro(/different from the old/i.test(error.message)
        ? 'A nova senha deve ser diferente da atual.'
        : 'Não foi possível trocar a senha. Tente de novo.');
      return;
    }
    setAberto(false); setNovaSenha(''); setConfirmaSenha(''); setTrocada(true);
  }

  return (
    <>
      <Linha antes={<QuadroIcone icone={KeyRound} tom="neutro" />} titulo="Trocar senha"
        apoio={trocada ? <Selo texto="Senha alterada" tom="verde" icone={Check} /> : `Use ${SENHA_MINIMA} caracteres ou mais`}
        depois={<ChevronRight size={18} color={C.text4} strokeWidth={2} />} onPress={() => { setTrocada(false); setAberto(true); }} />
      <Gaveta visivel={aberto} titulo="Trocar senha" aoFechar={fechar}
        pe={<Botao cheio texto={trocando ? 'Trocando…' : 'Trocar senha'} rotulo="Confirmar a troca da senha" onPress={() => void trocar()} disabled={trocando || !novaSenha || !confirmaSenha} />}>
        <CampoSenha titulo="Nova senha" value={novaSenha} onChangeText={setNovaSenha} autoComplete="new-password" />
        <ForcaDaSenha senha={novaSenha} />
        <CampoSenha titulo="Confirmar nova senha" value={confirmaSenha} onChangeText={setConfirmaSenha} autoComplete="new-password" />
        {igual && !erro && <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.greenTexto }}>As senhas são iguais</Text>}
        {!!erro && <Erro texto={erro} />}
      </Gaveta>
    </>
  );
}
