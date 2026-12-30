'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AtSign, Check, ChevronRight, KeyRound, Loader2, LogOut, Mail, X } from 'lucide-react';
import { CampoSenha, ForcaDaSenha } from '@/components/CampoSenha';
import { Janela } from '@/components/Janela';
import { Retrato } from '@/components/Retrato';
import { desinscreverPushDoNavegador } from '@/components/SwRegister';
import { createClient } from '@/lib/supabase/client';
import { maskComCursor, maskPhone } from '@/lib/masks';
import { SENHA_MINIMA, validarNovaSenha } from '@/lib/senha';
import { MENSAGEM_EMAIL_CONFIRMACAO, validarTrocaEmail } from '@shared/configuracoes-empresa';

const supabase = createClient();

export type CamposPerfil = { nome: string; telefone: string };

/** Nome e telefone vão com o Salvar da tela; e-mail e senha têm o próprio caminho. */
export function SecaoPerfil({ perfil, mudar, enviar, foto, email, pendente, emailPedido, papel, avisar }: {
  perfil: CamposPerfil;
  mudar: (parte: Partial<CamposPerfil>) => void;
  /** Enter nos campos salva, como o botão da barra. */
  enviar: (e: FormEvent) => void;
  foto: string | null;
  email: string;
  /** Novo e-mail que ainda espera a confirmação pelo link. */
  pendente: string;
  emailPedido: (novo: string) => void;
  papel: string;
  avisar: (texto: string, erro?: boolean) => void;
}) {
  const [janela, setJanela] = useState<'email' | 'senha' | null>(null);
  const [enviado, setEnviado] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const router = useRouter();

  async function sair() {
    setSaindo(true);
    // Antes do signOut: a inscrição de push deste navegador sai junto com a conta.
    await desinscreverPushDoNavegador();
    const { error } = await supabase.auth.signOut();
    if (error) { setSaindo(false); avisar('Não foi possível sair. Tente de novo.', true); return; }
    router.push('/login');
  }

  return (
    <>
      <div className="cf-pessoa">
        <Retrato nome={perfil.nome} src={foto} tam={64} equipe/>
        <div><b>{perfil.nome || 'Seu nome'}</b><small>{papel}</small></div>
      </div>
      <form className="pc-dupla" noValidate onSubmit={enviar}>
        <label className="pc-campo"><span>Nome</span>
          <input value={perfil.nome} onChange={e => mudar({ nome: e.target.value })} aria-required placeholder="Seu nome completo" autoComplete="name"/>
        </label>
        <label className="pc-campo"><span>Telefone</span>
          <input value={perfil.telefone} onChange={e => maskComCursor(e.target, maskPhone, m => mudar({ telefone: m }))}
            placeholder="(11) 99999-9999" inputMode="numeric" maxLength={15} autoComplete="tel-national"/>
        </label>
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>Salvar</button>
      </form>

      <h3>Acesso</h3>
      {pendente && (
        <p className="pc-nota ambar" role="status">
          <Mail size={18} aria-hidden/>
          <span>
            {enviado && <>{MENSAGEM_EMAIL_CONFIRMACAO} </>}
            <b>Confirmação pendente.</b> Novo e-mail: <b>{pendente}</b>. Verifique a caixa de entrada e clique no link enviado.
          </span>
        </p>
      )}
      <ul className="cf-linhas">
        <li>
          <button type="button" onClick={() => setJanela('email')}>
            <AtSign size={19} aria-hidden/>
            <span><b>Alterar e-mail</b><small>{email}</small></span>
            <ChevronRight size={18} aria-hidden/>
          </button>
        </li>
        <li>
          <button type="button" onClick={() => setJanela('senha')}>
            <KeyRound size={19} aria-hidden/>
            <span><b>Trocar senha</b><small>Use {SENHA_MINIMA} caracteres ou mais</small></span>
            <ChevronRight size={18} aria-hidden/>
          </button>
        </li>
        <li>
          <button type="button" className="perigo" onClick={sair} disabled={saindo}>
            {saindo ? <Loader2 size={19} className="animate-spin" aria-hidden/> : <LogOut size={19} aria-hidden/>}
            <span><b>{saindo ? 'Saindo…' : 'Sair desta conta'}</b><small>Este aparelho deixa de receber os seus avisos</small></span>
          </button>
        </li>
      </ul>

      {janela === 'email' && (
        <JanelaEmail atual={email} sair={() => setJanela(null)}
          enviado={novo => { setJanela(null); setEnviado(true); emailPedido(novo); }}/>
      )}
      {janela === 'senha' && (
        <JanelaSenha email={email} sair={() => setJanela(null)} trocada={() => { setJanela(null); avisar('Senha alterada.'); }}/>
      )}
    </>
  );
}

function Topo({ titulo }: { titulo: string }) {
  return (
    <div className="janela-topo">
      <h2>{titulo}</h2>
      <button type="button" className="icone" aria-label="Fechar" data-dispensar><X size={18}/></button>
    </div>
  );
}

function JanelaEmail({ atual, sair, enviado }: { atual: string; sair: () => void; enviado: (novo: string) => void }) {
  const [novoEmail, setNovoEmail] = useState('');
  const [novoEmailConf, setNovoEmailConf] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroEmail, setErroEmail] = useState('');

  async function solicitar() {
    setErroEmail('');
    // Mesma validação do app (shared): formato, confirmação e diferente do atual, sem diferenciar maiúsculas.
    const erroValidacao = validarTrocaEmail(novoEmail, novoEmailConf, atual);
    if (erroValidacao) { setErroEmail(erroValidacao); return; }
    const email = novoEmail.trim().toLowerCase();

    setEnviando(true);
    const { error } = await supabase.auth.updateUser({ email });
    setEnviando(false);
    if (error) {
      setErroEmail(/already|registered|exists/i.test(error.message)
        ? 'Este e-mail já está em uso.'
        : 'Não foi possível enviar o link. Tente de novo.');
      return;
    }
    enviado(email);
  }

  return (
    <Janela titulo="Alterar e-mail" tipo="cf-janela" sair={sair}>
      <Topo titulo="Alterar e-mail"/>
      <form noValidate onSubmit={e => { e.preventDefault(); void solicitar(); }}>
        <p className="cf-apoio">E-mail atual: <b>{atual}</b></p>
        <label className="pc-campo"><span>Novo e-mail</span>
          <input type="email" value={novoEmail} onChange={e => setNovoEmail(e.target.value)} placeholder="novo@email.com" autoComplete="off"/>
        </label>
        <label className="pc-campo"><span>Confirmar novo e-mail</span>
          <input type="email" value={novoEmailConf} onChange={e => setNovoEmailConf(e.target.value)} placeholder="novo@email.com" autoComplete="off"/>
        </label>
        {erroEmail && <p role="alert" className="pc-nota rosa">{erroEmail}</p>}
        <p className="cf-apoio">Enviamos um link de confirmação para o novo endereço. O e-mail atual só é substituído depois que você clicar nele.</p>
        <div className="cf-acoes">
          <button type="button" className="cmd-botao" data-dispensar disabled={enviando}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={enviando || !novoEmail || !novoEmailConf}>
            {enviando && <Loader2 size={16} className="animate-spin" aria-hidden/>}{enviando ? 'Enviando…' : 'Enviar link'}
          </button>
        </div>
      </form>
    </Janela>
  );
}

/** Troca a senha de quem está na conta: nova e confirmação (o Supabase não pede a atual). */
function JanelaSenha({ email, sair, trocada }: { email: string; sair: () => void; trocada: () => void }) {
  const [novaSenha, setNovaSenha] = useState('');
  const [novaSenhaConf, setNovaSenhaConf] = useState('');
  const [trocando, setTrocando] = useState(false);
  const [erro, setErro] = useState('');
  const igual = novaSenha.length >= SENHA_MINIMA && novaSenha === novaSenhaConf;

  async function trocar() {
    setErro('');
    const erroSenha = validarNovaSenha(novaSenha, novaSenhaConf);
    if (erroSenha) { setErro(erroSenha); return; }
    setTrocando(true);
    const { error } = await supabase.auth.updateUser({ password: novaSenha });
    setTrocando(false);
    if (error) {
      setErro(/different from the old/i.test(error.message)
        ? 'A nova senha deve ser diferente da atual.'
        : 'Não foi possível trocar a senha. Tente de novo.');
      return;
    }
    trocada();
  }

  return (
    <Janela titulo="Trocar senha" tipo="cf-janela" sair={sair}>
      <Topo titulo="Trocar senha"/>
      <form noValidate onSubmit={e => { e.preventDefault(); void trocar(); }}>
        <label className="pc-campo"><span>Nova senha</span>
          <CampoSenha valor={novaSenha} onChange={setNovaSenha} autoComplete="new-password" rotulo="a nova senha"/>
        </label>
        <ForcaDaSenha senha={novaSenha}/>
        <label className="pc-campo"><span>Confirmar nova senha</span>
          <CampoSenha valor={novaSenhaConf} onChange={setNovaSenhaConf} autoComplete="new-password" rotulo="a confirmação"/>
        </label>
        {igual && !erro && <p className="cf-certo"><Check size={16} aria-hidden/> As senhas são iguais</p>}
        {erro && <p role="alert" className="pc-nota rosa">{erro}</p>}
        <div className="cf-acoes">
          <button type="button" className="cmd-botao" data-dispensar disabled={trocando}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={trocando || !novaSenha || !novaSenhaConf}>
            {trocando && <Loader2 size={16} className="animate-spin" aria-hidden/>}{trocando ? 'Trocando…' : 'Trocar senha'}
          </button>
        </div>
        {/* Diz ao gerenciador de senhas de qual conta é a senha nova. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly className="hidden" tabIndex={-1} aria-hidden/>
      </form>
    </Janela>
  );
}
