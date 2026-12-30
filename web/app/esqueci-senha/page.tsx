'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Mail } from 'lucide-react';
import { BotaoEnviar, Quadro, Recado } from '@/components/entrada/Quadro';
import { createClient } from '@/lib/supabase/client';
import { pedirLinkDeSenha } from '@shared/recuperar-senha';

const supabase = createClient();

export default function EsqueciSenhaPage() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [conferido, setConferido] = useState(false);
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setErro('');
    setLoading(true);
    const r = await pedirLinkDeSenha(supabase, email, `${window.location.origin}/auth/callback?next=/redefinir-senha`);
    setLoading(false);
    if (r.erro !== null) { setErro(r.erro); return; }
    setConferido(r.conferido);
    setEnviado(true);
  }

  return (
    <Quadro frase="Acontece. A gente resolve em um minuto." etapa={String(enviado)}>
      {enviado ? (
        <Recado icone={Mail} titulo="Veja sua caixa de entrada">
          <p className="en-apoio" role="status">
            {conferido
              ? <>Enviamos para <strong>{email.trim()}</strong> o link para redefinir sua senha. Ele chega em instantes.</>
              : <>Se <strong>{email.trim()}</strong> estiver cadastrado, você vai receber um e-mail com o link para redefinir sua senha em instantes.</>}
          </p>
          <Link href="/login" className="cmd-botao cheio en-botao">Voltar para o login</Link>
          <button type="button" className="cmd-botao en-botao" onClick={() => setEnviado(false)}>Usar outro e-mail</button>
        </Recado>
      ) : (
        <>
          <h1>Vamos recuperar seu acesso</h1>
          <p className="en-apoio">Informe seu e-mail e enviaremos um link de redefinição</p>
          <form onSubmit={enviar}>
            <label className="pc-campo"><span>E-mail</span>
              <input className="pc-entrada" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com" required/>
            </label>
            {erro && <p role="alert" className="en-erro">{erro}</p>}
            <BotaoEnviar espera={loading} texto="Enviar link de redefinição" esperando="Enviando..."/>
          </form>
          <p className="en-rodape"><Link className="en-link" href="/login"><ArrowLeft size={16} aria-hidden/> Voltar para o login</Link></p>
        </>
      )}
    </Quadro>
  );
}
