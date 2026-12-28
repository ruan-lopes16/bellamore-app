'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CalendarDays, Check, MailOpen, MailX, Percent, Receipt } from 'lucide-react';
import { FormNovaSenha } from '@/components/entrada/FormNovaSenha';
import { Quadro, Recado } from '@/components/entrada/Quadro';
import { mensagemErroEntrada } from '@/lib/auth/erros-entrada';
import { SENHA_MINIMA, validarNovaSenha } from '@/lib/senha';
import { createClient } from '@/lib/supabase/client';
import { rotaInicial } from '@/lib/permissions';
import { trocarEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import type { PerfilRole } from '@/types';

type Estado = 'carregando' | 'formulario' | 'sucesso' | 'erro';

export default function AceitarConvitePage() {
  const router = useRouter();
  const supabase = createClient();

  const [estado, setEstado] = useState<Estado>('carregando');
  const [erro, setErro] = useState('');
  const [nome, setNome] = useState('');
  const [empresaNome, setEmpresaNome] = useState('');
  // Empresa do convite quando a pessoa já tem outra: só vira a ativa DEPOIS do aceite (senha definida).
  const [empresaConviteId, setEmpresaConviteId] = useState<string | null>(null);
  const [role, setRole] = useState<PerfilRole | 'owner'>('profissional');

  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        // A rota é pública (proxy-rules): sem sessão, o link não veio do e-mail ou já expirou.
        setErro('Convite inválido ou expirado. Peça para reenviarem o convite.');
        setEstado('erro');
        return;
      }

      setNome((user.user_metadata?.nome as string) || '');

      // Empresa do convite = o vínculo ativo mais recente (a API devolve em ordem de criação).
      // Abrir a página não troca a empresa ativa: a troca é feita só depois do aceite com sucesso.
      try {
        const res = await fetch('/api/empresa-ativa');
        if (res.ok) {
          const { vinculos } = await res.json() as { vinculos: { empresa_id: string; nome: string; role: string | null }[] };
          const convite = vinculos[vinculos.length - 1];
          if (convite) {
            setRole((convite.role ?? 'profissional') as PerfilRole | 'owner');
            setEmpresaNome(convite.nome);
            if (vinculos.length >= 2) setEmpresaConviteId(convite.empresa_id);
          }
        }
      } catch { /* só o nome da empresa no topo: segue sem ele */ }

      setEstado('formulario');
    })();
  }, [supabase]);

  async function confirmarSenha(senha: string, confirmar: string) {
    setErro('');

    const erroSenha = validarNovaSenha(senha, confirmar);
    if (erroSenha) {
      setErro(erroSenha);
      return;
    }

    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setSalvando(false);

    if (error) {
      setErro(mensagemErroEntrada(error, 'ativar a conta'));
      return;
    }

    // Aceite concluído: agora sim a empresa do convite passa a ser a ativa (cookie validado pelo servidor).
    if (empresaConviteId) await trocarEmpresaAtiva(empresaConviteId).catch(() => {});
    setEstado('sucesso');
  }

  return (
    <Quadro frase="Sua agenda, suas comandas e sua comissão." etapa={estado}>
      {estado === 'carregando' && <Recado icone={MailOpen} titulo="Um instante"><p className="en-apoio" role="status">Validando seu convite...</p></Recado>}
      {estado === 'erro' && (
        <Recado icone={MailX} tom="rosa" titulo="Não deu para abrir o convite">
          <p className="en-apoio" role="alert">{erro}</p>
          <Link href="/login" className="cmd-botao cheio en-botao">Ir para o login</Link>
        </Recado>
      )}
      {estado === 'formulario' && (
        <>
          <h1>{empresaNome ? `Entre para a equipe ${empresaNome}` : 'Entre para a equipe'}</h1>
          <p className="en-apoio">{nome ? `Oi, ${nome}! ` : ''}Crie uma senha de {SENHA_MINIMA} caracteres ou mais para acessar sua conta.</p>
          {role === 'profissional' && empresaNome && (
            <ul className="en-lista">
              <li><CalendarDays size={20} aria-hidden/> Sua agenda do dia, da semana e do mês</li>
              <li><Receipt size={20} aria-hidden/> As comandas de quem você atende</li>
              <li><Percent size={20} aria-hidden/> Quanto já ganhou e o que falta receber</li>
            </ul>
          )}
          <FormNovaSenha rotulo="Senha" enviar={confirmarSenha} erro={erro} salvando={salvando} texto="Ativar minha conta" esperando="Ativando conta..."/>
        </>
      )}
      {estado === 'sucesso' && (
        <Recado icone={Check} tom="verde" titulo="Tudo certo!">
          <p className="en-apoio" role="status">Sua conta foi ativada{empresaNome ? ` e você já faz parte da equipe de ${empresaNome}` : ''}.</p>
          <button type="button" onClick={() => router.push(rotaInicial(role))} className="cmd-botao cheio en-botao">Continuar</button>
        </Recado>
      )}
    </Quadro>
  );
}
