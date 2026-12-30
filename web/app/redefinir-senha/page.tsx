'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, KeyRound, LinkIcon } from 'lucide-react';
import { FormNovaSenha } from '@/components/entrada/FormNovaSenha';
import { Quadro, Recado } from '@/components/entrada/Quadro';
import { mensagemErroEntrada } from '@/lib/auth/erros-entrada';
import { SENHA_MINIMA, validarNovaSenha } from '@/lib/senha';
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();

type Estado = 'carregando' | 'formulario' | 'sucesso' | 'erro';

export default function RedefinirSenhaPage() {
  const router = useRouter();

  const [estado, setEstado] = useState<Estado>('carregando');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setErro('Este link de redefinição é inválido ou já expirou. Peça um novo link.');
        setEstado('erro');
        return;
      }
      setEstado('formulario');
    })();
  }, []);

  async function confirmarSenha(senha: string, confirmar: string) {
    setErro('');

    const erroSenha = validarNovaSenha(senha, confirmar);
    if (erroSenha) {
      setErro(erroSenha);
      return;
    }

    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });

    if (error) {
      setSalvando(false);
      setErro(mensagemErroEntrada(error, 'salvar a nova senha'));
      return;
    }

    // Encerra a sessão de recovery para forçar login explícito com a nova senha.
    await supabase.auth.signOut();
    setSalvando(false);
    setEstado('sucesso');
  }

  return (
    <Quadro frase="Uma senha nova e tudo segue de onde parou." etapa={estado}>
      {estado === 'carregando' && <Recado icone={KeyRound} titulo="Nova senha"><p className="en-apoio" role="status">Validando seu link...</p></Recado>}
      {estado === 'erro' && (
        <Recado icone={LinkIcon} tom="rosa" titulo="Este link não vale mais">
          <p className="en-apoio" role="alert">{erro}</p>
          <Link href="/esqueci-senha" className="cmd-botao cheio en-botao">Pedir um novo link</Link>
        </Recado>
      )}
      {estado === 'formulario' && (
        <>
          <h1>Crie uma senha nova</h1>
          <p className="en-apoio">Use {SENHA_MINIMA} caracteres ou mais. Ela vale no computador e no celular.</p>
          <FormNovaSenha rotulo="Nova senha" enviar={confirmarSenha} erro={erro} salvando={salvando} texto="Salvar nova senha" esperando="Salvando..."/>
        </>
      )}
      {estado === 'sucesso' && (
        <Recado icone={Check} tom="verde" titulo="Senha redefinida!">
          <p className="en-apoio" role="status">Sua senha foi redefinida com sucesso. Entre novamente para continuar.</p>
          <button type="button" onClick={() => router.push('/login')} className="cmd-botao cheio en-botao">Ir para o login</button>
        </Recado>
      )}
    </Quadro>
  );
}
