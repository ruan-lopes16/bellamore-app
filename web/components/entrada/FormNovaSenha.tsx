'use client';

import { useState, type FormEvent } from 'react';
import { CampoSenha, ForcaDaSenha } from '@/components/CampoSenha';
import { BotaoEnviar } from '@/components/entrada/Quadro';
import { SENHA_MINIMA } from '@/lib/senha';

/** Senha nova com confirmação, usada ao aceitar o convite e ao redefinir. A tela valida e grava. */
export function FormNovaSenha({ rotulo, enviar, erro, salvando, texto, esperando }: {
  rotulo: string;
  enviar: (senha: string, confirmar: string) => void;
  erro: string;
  salvando: boolean;
  texto: string;
  esperando: string;
}) {
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  // Só avisa quando o que foi digitado já não tem como virar a senha: no meio da digitação, silêncio.
  const diferentes = !senha.startsWith(confirmar);
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (!salvando) enviar(senha, confirmar); }}>
      <div className="pc-campo">
        <label htmlFor="senha"><span>{rotulo}</span></label>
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
      <BotaoEnviar espera={salvando} texto={texto} esperando={esperando}/>
    </form>
  );
}
