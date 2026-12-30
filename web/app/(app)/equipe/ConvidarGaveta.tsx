'use client';

/**
 * Trazer alguém para a equipe: convite por e-mail (a pessoa cria a senha) ou acesso criado na hora
 * (a senha aparece uma vez, para copiar). Conta que já existe vira convite pendente.
 */
import { useState } from 'react';
import { AlertCircle, Check, Copy, Eye, EyeOff, Info, Sparkles } from 'lucide-react';
import { Alternador } from '@/components/Campos';
import { Gaveta } from '@/components/Gaveta';
import { SucessoCheck } from '@/components/SucessoCheck';
import { useScrollLock } from '@/lib/useScrollLock';
import { SENHA_MINIMA, validarSenhaMinima } from '@/lib/senha';
import { avancarComEnter } from '@/lib/formNav';
import { maskPhone } from '@/lib/masks';
import { mensagemCadastroEquipe } from '@/lib/convites-web';
import { rotuloContrato, type TipoContrato } from '@shared/equipe';
import type { ConvitePendente } from '@shared/convites-consultas';
import { CampoComissao } from './CampoComissao';
import { primeiroNome, type Profissional } from './tipos';

function gerarSenha() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const sorteio = crypto.getRandomValues(new Uint32Array(10));
  let s = '';
  for (let i = 0; i < 10; i++) s += chars[sorteio[i] % chars.length];
  return s;
}

export function ConvidarGaveta({ empresaId, isOwner, equipe, onClose, onSalvo, onConvitePendente }: {
  empresaId: string;
  /** Só a dona cria gestora (mesma regra das APIs de convite e de cadastro). */
  isOwner: boolean;
  /** Quem já está na lista, para avisar antes de convidar duas vezes. */
  equipe: Profissional[];
  onClose: () => void;
  onSalvo: (p: Profissional, mensagem?: string) => void;
  /** Conta já existente fora da equipe: nasce um convite pendente, sem vínculo. */
  onConvitePendente: (convite: ConvitePendente | null, mensagem: string) => void;
}) {
  useScrollLock();
  const [nome,          setNome]          = useState('');
  const [telefone,      setTelefone]      = useState('');
  const [email,         setEmail]         = useState('');
  const [modoAcesso,    setModoAcesso]    = useState<'convite' | 'senha'>('convite');
  const [senha,         setSenha]         = useState('');
  const [verSenha,      setVerSenha]      = useState(false);
  const [comissao,      setComissao]      = useState('');
  const [role,          setRole]          = useState<'gestor' | 'profissional'>('profissional');
  const [tipoContrato,  setTipoContrato]  = useState<TipoContrato | ''>('');
  const [salvando,      setSalvando]      = useState(false);
  const [erro,          setErro]          = useState('');
  const [credenciais,   setCredenciais]   = useState<{ email: string; senha: string } | null>(null);
  const [copiado,       setCopiado]       = useState(false);
  const [membroPendente, setMembroPendente] = useState<Profissional | null>(null);

  const jaNaEquipe = equipe.find(p => p.user.email && p.user.email.toLowerCase() === email.trim().toLowerCase());

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setErro('');

    const erroSenha = modoAcesso === 'senha' ? validarSenhaMinima(senha) : null;
    if (erroSenha) {
      setErro(erroSenha);
      return;
    }

    setSalvando(true);
    const usarConvite = modoAcesso === 'convite';
    let res: Response;
    try {
      res = await fetch(usarConvite ? '/api/convites' : '/api/profissionais', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          empresaId,
          nome:                 nome.trim(),
          telefone:             telefone.trim() || null,
          email:                email.trim(),
          senha:                usarConvite ? undefined : senha,
          // Só vai o que foi preenchido: readicionar alguém da equipe nunca zera comissão/contrato.
          percentual_comissao:  comissao.trim() !== '' ? comissao.trim() : undefined,
          tipo_contrato:        tipoContrato || undefined,
          role,
        }),
      });
    } catch {
      setSalvando(false);
      setErro('Sem resposta do servidor. Antes de tentar de novo, confira se a pessoa já aparece na Equipe.');
      return;
    }

    const json = await res.json().catch(() => ({}));
    setSalvando(false);

    if (!res.ok) { setErro(json.error ?? 'Erro ao salvar.'); return; }

    if (json.status === 'convite_pendente') {
      onConvitePendente((json.convite as ConvitePendente | undefined) ?? null, mensagemCadastroEquipe('convite_pendente', nome.trim())!);
      return;
    }

    const membro: Profissional = {
      ...json.membro,
      total_mes: 0, atendimentos_mes: 0, comissao_mes: 0,
      comissao_pendente: 0, comissao_pendente_anterior: 0, ids_pendentes_mes: [],
    };

    if (!usarConvite && json.status === 'criado') {
      // Senha definida agora numa conta nova — mostra pra copiar antes de fechar.
      setMembroPendente(membro);
      setCredenciais({ email: email.trim(), senha });
      return;
    }

    onSalvo(membro, mensagemCadastroEquipe(json.status, nome.trim()));
  }

  async function copiarCredenciais() {
    if (!credenciais) return;
    try {
      await navigator.clipboard.writeText(`E-mail: ${credenciais.email}\nSenha: ${credenciais.senha}`);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setErro('Não foi possível copiar. Selecione o e-mail e a senha e copie à mão.');
    }
  }

  if (credenciais && membroPendente) {
    return (
      <Gaveta titulo="Conta criada!" aoFechar={() => onSalvo(membroPendente)} fundoFecha={false}>
        <div className="gaveta-corpo">
          <div className="eq-criada"><SucessoCheck/></div>
          <p className="text-sm text-text-2">
            Repasse esses dados para {nome.trim()} acessar o app. Eles só aparecem aqui, uma vez, e
            não ficam salvos em nenhum outro lugar.
          </p>
          <dl className="eq-credenciais">
            <div><dt>E-mail</dt><dd>{credenciais.email}</dd></div>
            <div><dt>Senha</dt><dd>{credenciais.senha}</dd></div>
          </dl>
          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>
        <div className="gaveta-pe">
          <button type="button" className="cmd-botao" onClick={copiarCredenciais} data-foco-inicial>
            {copiado ? <Check size={16}/> : <Copy size={16}/>} {copiado ? 'Copiado!' : 'Copiar e-mail e senha'}
          </button>
          <button type="button" className="cmd-botao cheio" onClick={() => onSalvo(membroPendente)}>Concluir</button>
        </div>
      </Gaveta>
    );
  }

  return (
    <Gaveta titulo="Convidar profissional" aoFechar={onClose}>
      <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
        <div className="gaveta-corpo">
          <div className="pc-campo">
            <Alternador rotulo="Como dar acesso" valor={modoAcesso}
              opcoes={[{ key: 'convite', label: 'Convidar por e-mail' }, { key: 'senha', label: 'Criar acesso agora' }]}
              onChange={m => { setModoAcesso(m); if (m === 'senha' && !senha) { setSenha(gerarSenha()); setVerSenha(true); } }}/>
            <small>
              {modoAcesso === 'convite'
                ? 'Ela recebe um e-mail e cria a própria senha.'
                : 'Você define a senha agora e repassa pra ela por fora (WhatsApp, pessoalmente).'}
            </small>
          </div>
          <label className="pc-campo">Nome
            <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome completo" required data-foco-inicial autoComplete="off"/>
          </label>
          <label className="pc-campo">E-mail
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder="email@exemplo.com" type="email" required autoComplete="off"/>
          </label>
          {jaNaEquipe && (
            <p className="pc-nota marca" role="status">
              <Info size={17}/>
              <span>{jaNaEquipe.ativo
                ? `${primeiroNome(jaNaEquipe.user.nome)} já está na equipe com este e-mail. Para mudar comissão ou contrato, abra o perfil dela.`
                : `${primeiroNome(jaNaEquipe.user.nome)} está desativada. É mais simples abrir o perfil dela e reativar.`}</span>
            </p>
          )}
          {modoAcesso === 'senha' && (
            <div className="pc-campo">
              <span className="eq-comissao-topo">
                <label htmlFor="eq-senha">Senha</label>
                <button type="button" className="pc-link" onClick={() => { setSenha(gerarSenha()); setVerSenha(true); }}><Sparkles size={14}/> Gerar senha</button>
              </span>
              <span className="eq-senha">
                <input id="eq-senha" className="pc-entrada" type={verSenha ? 'text' : 'password'}
                  value={senha} onChange={e => setSenha(e.target.value)} autoComplete="new-password"
                  placeholder={`mínimo ${SENHA_MINIMA} caracteres`} required minLength={SENHA_MINIMA}/>
                <button type="button" onClick={() => setVerSenha(v => !v)} aria-label={verSenha ? 'Esconder senha' : 'Mostrar senha'}>
                  {verSenha ? <EyeOff size={17}/> : <Eye size={17}/>}
                </button>
              </span>
            </div>
          )}
          <label className="pc-campo">Telefone
            <input value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))} placeholder="(11) 99999-9999" type="tel" maxLength={15} autoComplete="off"/>
          </label>
          {isOwner && (
            <div className="pc-campo">Papel
              <Alternador rotulo="Papel" valor={role} onChange={setRole}
                opcoes={[{ key: 'profissional', label: 'Profissional' }, { key: 'gestor', label: 'Gestora' }]}/>
              <small>O que cada papel pode fazer fica em Configurações, Permissões.</small>
            </div>
          )}
          <label className="pc-campo">Tipo de contrato
            <select value={tipoContrato} onChange={e => setTipoContrato(e.target.value as TipoContrato | '')}>
              <option value="">Sem informar</option>
              <option value="pj">{rotuloContrato('pj')}</option>
              <option value="clt">{rotuloContrato('clt')}</option>
            </select>
          </label>
          <CampoComissao valor={comissao} onChange={setComissao}/>
          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>
        <div className="gaveta-pe">
          <button type="button" className="cmd-botao" onClick={onClose}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={salvando || !nome.trim() || !email.trim()}>
            {salvando
              ? (modoAcesso === 'convite' ? 'Enviando convite...' : 'Salvando...')
              : (modoAcesso === 'convite' ? 'Enviar convite' : 'Adicionar')}
          </button>
        </div>
      </form>
    </Gaveta>
  );
}
