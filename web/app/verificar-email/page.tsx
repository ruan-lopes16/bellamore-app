'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { Quadro, Recado } from '@/components/entrada/Quadro';
import { urlCallback } from '@/lib/auth/destino-pos-login';
import { mensagemErroEntrada } from '@/lib/auth/erros-entrada';
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();

function VerificarEmailContent() {
  const params = useSearchParams();
  const email = params.get('email') ?? '';
  const [reenviando, setReenviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  async function reenviar() {
    if (!email) {
      setAviso({ tipo: 'erro', texto: 'Volte e faça o cadastro novamente.' });
      return;
    }
    setAviso(null);
    setReenviando(true);
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      // Mesmo destino do cadastro: conta nova vai criar o estúdio.
      options: { emailRedirectTo: urlCallback(window.location.origin, '/criar-empresa') },
    });
    setReenviando(false);
    if (error) setAviso({ tipo: 'erro', texto: mensagemErroEntrada(error, 'reenviar o e-mail') });
    else setAviso({ tipo: 'ok', texto: 'Reenviamos o e-mail de confirmação. Verifique também a pasta de spam.' });
  }

  return (
    <Quadro frase="Falta só confirmar que é você.">
      <Recado icone={MailCheck} titulo="Confira seu e-mail">
        <p className="en-apoio">Enviamos um link de confirmação para <strong>{email || 'seu e-mail'}</strong>.</p>
        <ol className="en-passos">
          <li>Abra o e-mail que enviamos</li>
          <li>Clique no link de confirmação</li>
          <li>Você será redirecionado para configurar seu estúdio</li>
        </ol>
        <Link href="/login" className="cmd-botao cheio en-botao">Já confirmei, entrar</Link>
        <button type="button" onClick={reenviar} disabled={reenviando} className="cmd-botao en-botao">
          {reenviando ? 'Reenviando...' : 'Reenviar e-mail'}
        </button>
        {aviso && <p role={aviso.tipo === 'ok' ? 'status' : 'alert'} className={aviso.tipo === 'ok' ? 'en-certo' : 'en-erro'}>{aviso.texto}</p>}
        <p className="en-rodape">Não recebeu? Verifique a pasta de spam.</p>
      </Recado>
    </Quadro>
  );
}

export default function VerificarEmailPage() {
  return (
    <Suspense>
      <VerificarEmailContent />
    </Suspense>
  );
}
