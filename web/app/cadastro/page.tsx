'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CampoSenha, ForcaDaSenha } from '@/components/CampoSenha';
import { BotaoEnviar, Quadro } from '@/components/entrada/Quadro';
import { urlCallback } from '@/lib/auth/destino-pos-login';
import { mensagemErroEntrada } from '@/lib/auth/erros-entrada';
import { SENHA_MINIMA, validarSenhaMinima } from '@/lib/senha';
import { createClient } from '@/lib/supabase/client';

export default function CadastroPage() {
  const router = useRouter();
  const supabase = createClient();

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);
  // Só avisa quando o que foi digitado já não tem como virar a senha: no meio da digitação, silêncio.
  const diferentes = !senha.startsWith(confirmar);

  async function cadastrar(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setErro('');

    const erroSenha = validarSenhaMinima(senha);
    if (erroSenha) { setErro(erroSenha); return; }
    if (senha !== confirmar) { setErro('As senhas não coincidem.'); return; }

    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email,
      password: senha,
      options: {
        data: { nome: nome.trim() },
        // Conta nova não tem empresa: o link do e-mail leva direto para criar o estúdio.
        emailRedirectTo: urlCallback(window.location.origin, '/criar-empresa'),
      },
    });
    if (error) {
      setLoading(false);
      setErro(mensagemErroEntrada(error, 'criar a conta'));
      return;
    }
    router.push(`/verificar-email?email=${encodeURIComponent(email)}`);
  }

  return (
    <Quadro frase="Agenda, caixa e equipe sem planilha.">
      <h1>Crie sua conta</h1>
      <p className="en-apoio">Acesso mediante convite do administrador</p>
      <form onSubmit={cadastrar}>
        <label className="pc-campo"><span>Nome completo</span>
          <input className="pc-entrada" type="text" autoComplete="name" value={nome} onChange={e => setNome(e.target.value)} placeholder="Seu nome" required/>
        </label>
        <label className="pc-campo"><span>E-mail</span>
          <input className="pc-entrada" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com" required/>
        </label>
        <div className="pc-campo">
          <label htmlFor="senha"><span>Senha</span></label>
          <CampoSenha id="senha" autoComplete="new-password" valor={senha} onChange={setSenha} required minLength={SENHA_MINIMA}/>
          <ForcaDaSenha senha={senha}/>
        </div>
        <div className="pc-campo">
          <label htmlFor="confirmar"><span>Confirmar senha</span></label>
          <CampoSenha id="confirmar" autoComplete="new-password" valor={confirmar} onChange={setConfirmar} rotulo="a confirmação" required minLength={SENHA_MINIMA}
            aria-invalid={diferentes || undefined} aria-describedby={diferentes ? 'diferentes' : undefined}/>
          {diferentes && <small id="diferentes" className="en-dif">As senhas não coincidem</small>}
        </div>
        {erro && <p role="alert" className="en-erro">{erro}</p>}
        <BotaoEnviar espera={loading} texto="Criar conta" esperando="Criando conta..."/>
      </form>
      <p className="en-rodape">Já tem conta? <Link className="en-link" href="/login">Entrar</Link></p>
    </Quadro>
  );
}
