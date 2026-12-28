'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CampoSenha } from '@/components/CampoSenha';
import { BotaoEnviar, Quadro } from '@/components/entrada/Quadro';
import { emailNaoConfirmado, mensagemErroEntrada } from '@/lib/auth/erros-entrada';
import { createClient } from '@/lib/supabase/client';
import { nextSeguro } from '@shared/navegacao';

/** useSearchParams exige Suspense nesta versão do Next (build estático). */
export default function LoginPage() {
  return <Suspense fallback={null}><LoginConteudo/></Suspense>;
}

function LoginConteudo() {
  const router = useRouter();
  const params = useSearchParams();
  const supabase = createClient();
  // Volta para onde a pessoa estava (proxy manda ?next=); só caminho interno, senão /dashboard.
  const destino = nextSeguro(params.get('next'));

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [semConfirmar, setSemConfirmar] = useState(false);
  const [loading, setLoading] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setErro(''); setSemConfirmar(false);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) {
      setLoading(false);
      setErro(mensagemErroEntrada(error, 'entrar'));
      setSemConfirmar(emailNaoConfirmado(error));
      return;
    }
    // Mantém loading=true: o botão segue em espera durante a navegação.
    router.push(destino);
    router.refresh();
  }

  return (
    <Quadro frase="O dia do estúdio inteiro em uma tela.">
      <h1>Que bom ter você de volta</h1>
      <p className="en-apoio">Acesse sua conta para continuar</p>
      <form onSubmit={entrar}>
        <label className="pc-campo"><span>E-mail</span>
          <input id="email" className="pc-entrada" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}
            placeholder="seu@email.com" required/>
        </label>
        <div className="pc-campo">
          <label htmlFor="senha"><span>Senha</span></label>
          <CampoSenha id="senha" autoComplete="current-password" valor={senha} onChange={setSenha} required/>
        </div>
        <Link className="en-link en-esqueci" href="/esqueci-senha">Esqueci minha senha</Link>
        {erro && (
          <p role="alert" className="en-erro">
            {erro}{semConfirmar && <> <Link href={`/verificar-email?email=${encodeURIComponent(email)}`}>Reenviar o e-mail</Link></>}
          </p>
        )}
        <BotaoEnviar espera={loading} texto="Entrar" esperando="Entrando..."/>
      </form>
    </Quadro>
  );
}
