'use client';

import { ModalTeclado } from '@/components/ModalTeclado';
import { Retrato } from '@/components/Retrato';

import UltimosAcessos from '@/components/equipe/UltimosAcessos';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { SENHA_MINIMA, validarSenhaMinima } from '@/lib/senha';
import { useState, useEffect, useRef } from 'react';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import {
  X, Phone, Edit3, PowerOff, Power, UserCog, ChevronRight, CheckCircle2,
  Eye, EyeOff, Copy, Check, Sparkles, Shield, MessageCircle, Mail,
} from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { definicaoEquipe } from '@shared/exportacao/equipe';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import Link from 'next/link';
import { chaveMesBRT, rotuloMesAno } from '@shared/periodos';
import { MENSAGEM_PAGAMENTO_PARCIAL } from '@shared/comissoes';
import { carregarEquipe, alterarAtivo, alterarPapel, type MembroEquipe } from '@shared/equipe-consultas';
import { rotuloContrato, normalizarComissao, numerosVisiveis, type TipoContrato } from '@shared/equipe';
import { pagarComissoes } from '@shared/comissoes-consultas';
import { carregarConfigPermissoes } from '@shared/permissoes-consultas';
import { usePermissoes } from '@/components/PermissoesProvider';
import { configVazia, contarExcecoes, rotulosExcecoes, podeGerenciarMembro, type ConfigPermissoes } from '@shared/permissoes';
import { Sk } from '@/components/Skeleton';
import { SmoothTabs } from '@/components/SmoothTabs';
import { mensagemCadastroEquipe } from '@/lib/convites-web';
import {
  carregarConvitesPendentes, cancelarConvite, carregarHistoricoEquipe, cursorHistoricoEquipe, podeCancelarConvite,
  type ConvitePendente,
} from '@shared/convites-consultas';
import {
  descreverHistoricoEquipe, quandoHistoricoEquipe, rotuloPapelEquipe, type LinhaHistoricoEquipe,
} from '@shared/equipe';
import { Secret } from '@/components/privacy';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { contatosCliente } from '@shared/clientes';
import { maskPhone } from '@/lib/masks';
import { avancarComEnter } from '@/lib/formNav';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { tintaNoTema } from '@/lib/cores';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

type Profissional = MembroEquipe;

// ── Helpers ───────────────────────────────────────────────────

function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}
const inputClass = "w-full h-10 px-3 rounded-lg border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass = "block text-[12.5px] font-medium text-text-2 mb-1.5";

function gerarSenha() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// ── Modal adicionar profissional ──────────────────────────────

function NovoProfModal({ empresaId, isOwner, onClose, onSalvo, onConvitePendente }: {
  empresaId: string;
  /** Só a dona cria gestora (mesma regra das APIs de convite e de cadastro). */
  isOwner: boolean;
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

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');

    const erroSenha = modoAcesso === 'senha' ? validarSenhaMinima(senha) : null;
    if (erroSenha) {
      setErro(erroSenha);
      return;
    }

    setSalvando(true);
    const usarConvite = modoAcesso === 'convite';
    const res = await fetch(usarConvite ? '/api/convites' : '/api/profissionais', {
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

  function copiarCredenciais() {
    if (!credenciais) return;
    navigator.clipboard.writeText(`E-mail: ${credenciais.email}\nSenha: ${credenciais.senha}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  if (credenciais && membroPendente) {
    return (
      <ModalTeclado aria-label="Conta criada" aoFechar={() => onSalvo(membroPendente)} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40"/>
        <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
          <div className="px-5 py-4 border-b border-[var(--color-border-soft)]">
            <h2 className="text-[17px] font-semibold text-text">Conta criada!</h2>
          </div>
          <div className="p-5 flex flex-col gap-4">
            <p className="text-sm text-text-2">
              Repasse esses dados para {nome.trim()} acessar o app. Eles só aparecem aqui, uma vez —
              não ficam salvos em nenhum outro lugar.
            </p>
            <div className="rounded-lg border border-border bg-bg p-3.5 flex flex-col gap-2.5">
              <div>
                <span className="text-[12px] text-text-3">E-mail</span>
                <p className="text-sm text-text font-medium font-mono">{credenciais.email}</p>
              </div>
              <div>
                <span className="text-[12px] text-text-3">Senha</span>
                <p className="text-sm text-text font-medium font-mono">{credenciais.senha}</p>
              </div>
            </div>
            <button type="button" onClick={copiarCredenciais}
              className="h-10 rounded-lg border border-border text-text-2 text-[13.5px] font-medium hover:bg-bg transition flex items-center justify-center gap-2">
              {copiado ? <Check size={15}/> : <Copy size={15}/>}
              {copiado ? 'Copiado!' : 'Copiar e-mail e senha'}
            </button>
            <button type="button" onClick={() => onSalvo(membroPendente)}
              className="press h-10 rounded-lg text-on-solid text-[13.5px] font-semibold transition" style={{ background: 'var(--color-primary)' }}>
              Concluir
            </button>
          </div>
        </div>
      </ModalTeclado>
    );
  }

  return (
    <ModalTeclado aria-label="Convidar profissional" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose}/>
      <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border-soft)]">
          <h2 className="text-[17px] font-semibold text-text">Convidar profissional</h2>
          <button aria-label="Fechar" onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="p-5 flex flex-col gap-4">
          <div>
            <label className={labelClass}>Nome *</label>
            <input value={nome} onChange={e => setNome(e.target.value)}
              placeholder="Nome completo" required className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>Telefone</label>
            <input value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))}
              placeholder="(11) 99999-9999" type="tel" maxLength={15} className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>E-mail *</label>
            <input value={email} onChange={e => setEmail(e.target.value)}
              placeholder="email@exemplo.com" type="email" required className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>Como dar acesso</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setModoAcesso('convite')}
                className="flex-1 h-10 rounded-lg border text-[12.5px] font-medium transition px-2"
                style={{
                  borderColor: modoAcesso === 'convite' ? 'var(--color-primary)' : 'var(--color-border)',
                  background:  modoAcesso === 'convite' ? 'var(--color-primary-soft)' : 'transparent',
                  color:       modoAcesso === 'convite' ? 'var(--color-primary)' : 'var(--color-text-2)',
                }}>
                Enviar convite por e-mail
              </button>
              <button type="button" onClick={() => setModoAcesso('senha')}
                className="flex-1 h-10 rounded-lg border text-[12.5px] font-medium transition px-2"
                style={{
                  borderColor: modoAcesso === 'senha' ? 'var(--color-primary)' : 'var(--color-border)',
                  background:  modoAcesso === 'senha' ? 'var(--color-primary-soft)' : 'transparent',
                  color:       modoAcesso === 'senha' ? 'var(--color-primary)' : 'var(--color-text-2)',
                }}>
                Definir senha agora
              </button>
            </div>
            <p className="text-xs text-text-3 mt-1.5 leading-snug">
              {modoAcesso === 'convite'
                ? 'Ela recebe um e-mail e cria a própria senha.'
                : 'Você define a senha agora e repassa pra ela por fora (WhatsApp, pessoalmente).'}
            </p>
          </div>
          {modoAcesso === 'senha' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className={`${labelClass} !mb-0`}>Senha *</label>
                <button type="button" onClick={() => { setSenha(gerarSenha()); setVerSenha(true); }}
                  className="text-xs font-semibold text-accent hover:underline flex items-center gap-1">
                  <Sparkles size={12}/> Gerar senha
                </button>
              </div>
              <div className="relative">
                <input
                  type={verSenha ? 'text' : 'password'}
                  value={senha} onChange={e => setSenha(e.target.value)}
                  placeholder={`mínimo ${SENHA_MINIMA} caracteres`} required minLength={SENHA_MINIMA}
                  className={`${inputClass} pr-11 font-mono`}/>
                <button type="button" onClick={() => setVerSenha(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-3 hover:text-text-2 transition">
                  {verSenha ? <EyeOff size={15}/> : <Eye size={15}/>}
                </button>
              </div>
            </div>
          )}
          {isOwner && (
            <div>
              <label className={labelClass}>Papel</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setRole('profissional')}
                  className="flex-1 h-10 rounded-lg border text-[13.5px] font-medium transition"
                  style={{
                    borderColor: role === 'profissional' ? 'var(--color-primary)' : 'var(--color-border)',
                    background:  role === 'profissional' ? 'var(--color-primary-soft)' : 'transparent',
                    color:       role === 'profissional' ? 'var(--color-primary)' : 'var(--color-text-2)',
                  }}>
                  Profissional
                </button>
                <button type="button" onClick={() => setRole('gestor')}
                  className="flex-1 h-10 rounded-lg border text-[13.5px] font-medium transition"
                  style={{
                    borderColor: role === 'gestor' ? 'var(--color-primary)' : 'var(--color-border)',
                    background:  role === 'gestor' ? 'var(--color-primary-soft)' : 'transparent',
                    color:       role === 'gestor' ? 'var(--color-primary)' : 'var(--color-text-2)',
                  }}>
                  Gestora
                </button>
              </div>
            </div>
          )}
          <div>
            <label className={labelClass}>Comissão por atendimento (%)</label>
            <div className="relative">
              <input value={comissao} onChange={e => setComissao(e.target.value)}
                inputMode="decimal" placeholder="0" min="0" max="100"
                className={`${inputClass} pr-8`}/>
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">%</span>
            </div>
          </div>
          <div>
            <label className={labelClass}>Tipo de contrato</label>
            <select value={tipoContrato} onChange={e => setTipoContrato(e.target.value as TipoContrato | '')}
              className={inputClass}>
              <option value="">Sem informar</option>
              <option value="pj">{rotuloContrato('pj')}</option>
              <option value="clt">{rotuloContrato('clt')}</option>
            </select>
          </div>
          {erro && <p className="text-red text-sm">{erro}</p>}
          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose}
              className="flex-1 h-10 rounded-lg border border-border text-text-2 text-[13.5px] font-medium hover:bg-bg transition">
              Cancelar
            </button>
            <button type="submit" disabled={salvando || !nome.trim() || !email.trim()}
              className="press flex-1 h-10 rounded-lg text-on-solid text-[13.5px] font-semibold transition disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
              {salvando
                ? (modoAcesso === 'convite' ? 'Enviando convite...' : 'Salvando...')
                : (modoAcesso === 'convite' ? 'Enviar convite' : 'Adicionar')}
            </button>
          </div>
        </form>
      </div>
    </ModalTeclado>
  );
}

// ── Modal editar informações ──────────────────────────────────

/**
 * Corpo do PATCH: empresaId/userId/membroId/nome/telefone sempre; e-mail, comissão e tipo de contrato
 * só quando mudaram em relação ao que foi carregado (conta antiga com e-mail divergente responderia
 * 409 a qualquer edição se o e-mail fosse sempre enviado).
 */
function camposAlterados(prof: Profissional, empresaId: string, v: {
  nome: string; telefone: string | null; emailNovo: string; emailAntigo: string; comissao: string; tipoContrato: TipoContrato | '';
}) {
  const corpo: Record<string, unknown> = {
    empresaId, userId: prof.user_id, membroId: prof.id, nome: v.nome, telefone: v.telefone,
  };
  if (v.emailNovo !== v.emailAntigo) corpo.email = v.emailNovo || null;
  // Texto cru: a API valida (0 a 100) e devolve a mensagem de erro; inválido nunca vira 0 em silêncio.
  if (normalizarComissao(v.comissao.trim()) !== prof.percentual_comissao) corpo.percentual_comissao = v.comissao.trim();
  if ((v.tipoContrato || null) !== prof.tipo_contrato) corpo.tipo_contrato = v.tipoContrato || null;
  return corpo;
}

function EditInfoModal({ prof, empresaId, onClose, onSalvo, onParcial }: {
  prof: Profissional;
  empresaId: string;
  onClose: () => void;
  onSalvo: (dados: { nome: string; telefone: string; email: string; comissao: number; tipoContrato: TipoContrato | null }) => void;
  /** Salvamento parcial: nome/contato gravados, comissão/contrato não. */
  onParcial: (dados: { nome: string; telefone: string; email: string | null }) => void;
}) {
  useScrollLock();
  const [nome,     setNome]     = useState(prof.user.nome);
  const [telefone, setTelefone] = useState(prof.user.telefone ?? '');
  const [email,    setEmail]    = useState(prof.user.email ?? '');
  const [comissao, setComissao] = useState(String(prof.percentual_comissao));
  const [tipoContrato, setTipoContrato] = useState<TipoContrato | ''>(prof.tipo_contrato ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');
  const [erroEmail, setErroEmail] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    setErro(''); setErroEmail(false); setSalvando(true);

    const emailNovo = email.trim();
    const emailAntigo = (prof.user.email ?? '').trim();
    const res = await fetch('/api/profissionais', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(camposAlterados(prof, empresaId, {
        nome: nome.trim(), telefone: telefone.trim() || null, emailNovo, emailAntigo, comissao, tipoContrato,
      })),
    });
    const json = await res.json().catch(() => ({}));
    setSalvando(false);
    if (!res.ok) {
      const msg: string = json.error ?? 'Erro ao salvar.';
      setErro(msg);
      setErroEmail(res.status === 409);
      // Salvamento parcial (400): nome e contato já foram gravados; a lista local acompanha.
      if (res.status === 400 && /salvos?, mas/.test(msg)) {
        const trocouEmail = /e-mail de login/.test(msg);
        onParcial({ nome: nome.trim(), telefone: telefone.trim(), email: trocouEmail ? emailNovo.toLowerCase() : null });
      }
      return;
    }

    onSalvo({
      nome: nome.trim(), telefone: telefone.trim(),
      email: (emailNovo || emailAntigo).toLowerCase(),
      comissao: normalizarComissao(comissao.trim()) ?? prof.percentual_comissao,
      tipoContrato: tipoContrato || null,
    });
  }

  return (
    <ModalTeclado aria-label="Editar profissional" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose}/>
      <div className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border-soft)]">
          <h2 className="text-[17px] font-semibold text-text">Editar profissional</h2>
          <button aria-label="Fechar" onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="p-5 flex flex-col gap-4">
          <div>
            <label className={labelClass}>Nome *</label>
            <input value={nome} onChange={e => setNome(e.target.value)}
              placeholder="Nome completo" required data-foco-inicial className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>Telefone</label>
            <input value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))}
              placeholder="(11) 99999-9999" type="tel" maxLength={15} className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>E-mail</label>
            <input value={email} onChange={e => setEmail(e.target.value)}
              placeholder="email@exemplo.com" type="email" className={inputClass}/>
            <p className="text-xs text-text-3 mt-1.5 leading-snug">Trocar o e-mail troca também o login dela no app.</p>
            {erro && erroEmail && <p className="text-red text-xs mt-1.5">{erro}</p>}
          </div>
          <div>
            <label className={labelClass}>Comissão por atendimento (%)</label>
            <div className="relative">
              <input value={comissao} onChange={e => setComissao(e.target.value)}
                inputMode="decimal" placeholder="0" min="0" max="100"
                className={`${inputClass} pr-8`}/>
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">%</span>
            </div>
          </div>
          <div>
            <label className={labelClass}>Tipo de contrato</label>
            <select value={tipoContrato} onChange={e => setTipoContrato(e.target.value as 'pj' | 'clt' | '')}
              className={inputClass}>
              <option value="">Sem informar</option>
              <option value="pj">{rotuloContrato('pj')}</option>
              <option value="clt">{rotuloContrato('clt')}</option>
            </select>
          </div>
          {erro && !erroEmail && <p className="text-red text-sm">{erro}</p>}
          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose}
              className="flex-1 h-10 rounded-lg border border-border text-text-2 text-[13.5px] font-medium hover:bg-bg transition">
              Cancelar
            </button>
            <button type="submit" disabled={salvando || !nome.trim()}
              className="press flex-1 h-10 rounded-lg text-on-solid text-[13.5px] font-semibold transition disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </ModalTeclado>
  );
}

// ── Linha e painel da profissional ───────────────────────────

const PAINEL = 'rounded-[10px] border border-border bg-surface';

/** Etiqueta pequena (papel, situação). */
function Chip({ children, tom = 'neutro' }: { children: React.ReactNode; tom?: 'neutro' | 'ok' | 'off' | 'primario' | 'alerta' }) {
  const cores = {
    neutro:   { background: 'var(--color-bg)',           color: 'var(--color-ink2)' },
    ok:       { background: 'var(--color-green-soft)',   color: 'var(--color-green)' },
    off:      { background: 'var(--color-bg)',           color: 'var(--color-ink4)' },
    primario: { background: 'var(--color-primary-soft)', color: 'var(--color-primary)' },
    alerta:   { background: 'var(--color-amber-soft)',   color: 'var(--color-amber)' },
  }[tom];
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] whitespace-nowrap" style={cores}>
      {children}
    </span>
  );
}

function rotuloPapel(role: 'owner' | 'gestor' | 'profissional') {
  return role === 'owner' ? 'Dona' : role === 'gestor' ? 'Gestora' : 'Profissional';
}

function Avatar({ nome, foto, ativo, tamanho = 32 }: { nome: string; foto?: string | null; ativo: boolean; tamanho?: number }) {
  let hue = 0;
  for (let i = 0; i < nome.length; i++) hue = (hue * 31 + nome.charCodeAt(i)) % 360;
  // Cor fixa por pessoa (derivada do nome): a mesma em toda visita.
  const cor = ativo ? tintaNoTema(`oklch(0.5 0.13 ${hue})`) : 'var(--color-ink4)';
  return (
    <span className="rounded-full flex items-center justify-center font-semibold flex-shrink-0"
      style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.36, color: cor, background: `color-mix(in oklab, ${cor} 14%, transparent)` }}>
      <Retrato nome={nome} src={foto}>{iniciais(nome)}</Retrato>
    </span>
  );
}

/** Linha da tabela (computador) e item da lista (celular). Clicar abre o painel da profissional. */
function LinhaProf({ prof, modo, visiveis, excecoes, onAbrir }: {
  prof: Profissional;
  modo: 'tabela' | 'lista';
  /** Números que a pessoa logada pode ver (`numerosVisiveis`): sem a chave, "—" em vez de zeros falsos. */
  visiveis: { producao: boolean; comissao: boolean };
  excecoes: number;
  onAbrir: () => void;
}) {
  const temPendente = visiveis.comissao && prof.comissao_pendente > 0;
  const papel = (
    <span className="inline-flex items-center gap-1.5">
      {rotuloPapel(prof.role)}
      {prof.role !== 'owner' && excecoes > 0 && (
        <span title="Tem exceções de permissão" className="inline-flex" style={{ color: 'var(--color-primary)' }}><Shield size={12}/></span>
      )}
    </span>
  );
  if (modo === 'tabela') return (
      <tr onClick={onAbrir} className="cursor-pointer transition hover:bg-bg" style={{ opacity: prof.ativo ? 1 : 0.62 }}>
        <td className="px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar nome={prof.user.nome} foto={prof.user.foto_url} ativo={prof.ativo}/>
            <div className="min-w-0 max-w-[220px]">
              <button type="button" className="text-left text-[13.5px] font-semibold text-text break-words" aria-label={`Abrir perfil de ${prof.user.nome}`}>{prof.user.nome}</button>
              <p className="xl:hidden text-[12px] text-text-3 break-words">{papel}</p>
            </div>
          </div>
        </td>
        <td className="hidden xl:table-cell px-4 py-3 text-[13.5px] text-text-2">{papel}</td>
        <td className="hidden xl:table-cell px-4 py-3 text-[13.5px] text-text-2">{prof.tipo_contrato ? rotuloContrato(prof.tipo_contrato) : '—'}</td>
        <td className="px-4 py-3 text-right text-[13.5px] text-text-2 tabular-nums"><Secret>{prof.percentual_comissao}%</Secret></td>
        <td className="hidden xl:table-cell px-4 py-3 text-right text-[13.5px] text-text-2 tabular-nums">{visiveis.producao ? <Secret>{prof.atendimentos_mes}</Secret> : '—'}</td>
        <td className="px-4 py-3 text-right text-[13.5px] font-medium text-text whitespace-nowrap">{visiveis.producao ? <Secret>{fmtBRL(prof.total_mes)}</Secret> : '—'}</td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-1.5">
            {prof.ativo ? <Chip tom="ok">Ativa</Chip> : <Chip tom="off">Desativada</Chip>}
            {temPendente && <Chip tom="alerta"><Secret>{fmtBRL(prof.comissao_pendente)}</Secret> a pagar</Chip>}
          </div>
        </td>
        <td className="px-3 py-3 text-right" style={{ color: 'var(--color-ink4)' }}><ChevronRight size={16}/></td>
      </tr>
  );
  return (
      <button type="button" onClick={onAbrir} className="w-full flex items-center gap-3 px-4 py-3 text-left transition active:bg-bg"
        style={{ opacity: prof.ativo ? 1 : 0.62 }}>
        <Avatar nome={prof.user.nome} foto={prof.user.foto_url} ativo={prof.ativo}/>
        <div className="flex-1 min-w-0">
          <p className="text-[13.5px] font-semibold text-text break-words">{prof.user.nome}</p>
          <p className="text-[12px] text-text-3 break-words">
            {rotuloPapel(prof.role)} · <Secret>{prof.percentual_comissao}%</Secret>{!prof.ativo && ' · Desativada'}
          </p>
        </div>
        <div className="text-right flex-shrink-0">
          <p className="text-[13px] font-semibold text-text whitespace-nowrap">{visiveis.producao ? <Secret>{fmtBRL(prof.total_mes)}</Secret> : '—'}</p>
          {temPendente && <p className="text-[11.5px] whitespace-nowrap" style={{ color: 'var(--color-amber)' }}><Secret>{fmtBRL(prof.comissao_pendente)}</Secret> a pagar</p>}
        </div>
      </button>
  );
}

/** Painel da profissional: números do mês, comissão, pagar e ações (editar, papel, ativar/desativar). */
function PainelProf({ prof, mes, excecoes, excecoesTitulo, visiveis, podeAlterarRole, podeGerenciar, onFechar, onEditInfo, onToggle, onPagar, onAlterarRole }: {
  prof: Profissional;
  mes: string;
  visiveis: { producao: boolean; comissao: boolean };
  /** Quantidade de exceções individuais de permissão desta pessoa. */
  excecoes: number;
  /** Rótulos das permissões em exceção, para o tooltip do selo. */
  excecoesTitulo?: string;
  podeAlterarRole: boolean;
  /** Editar dados/comissão e ativar/desativar — mesma regra da policy de UPDATE de empresa_membros. */
  podeGerenciar: boolean;
  onFechar: () => void;
  onEditInfo: () => void;
  onToggle: () => void;
  onPagar: () => Promise<void>;
  onAlterarRole: () => void;
}) {
  useScrollLock();
  const [pagando, setPagando] = useState(false);
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar`.
  const podePagar = usePermissoes().pode('comissoes.pagar');
  const temPendente = visiveis.comissao && prof.comissao_pendente > 0;
  const pagandoRef = useRef(false);
  const contatos = contatosCliente(prof.user.telefone);

  async function handlePagar() {
    // Ref (não só estado): dois cliques no mesmo frame nunca disparam dois pagamentos.
    if (pagandoRef.current) return;
    pagandoRef.current = true;
    setPagando(true);
    try { await onPagar(); } finally { pagandoRef.current = false; setPagando(false); }
  }

  const acao = 'press w-full h-10 rounded-lg border border-border text-[13.5px] font-medium flex items-center justify-center gap-2 transition hover:bg-bg';

  return (
    <ModalTeclado aria-label="Dados da profissional" aoFechar={onFechar} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onFechar}>
      <div className="bm-entra-modal relative bg-surface rounded-[12px] shadow-xl w-full max-w-md max-h-[90dvh] overflow-y-auto"
        onClick={e => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="flex items-start gap-3 p-5 pb-4">
          <Avatar nome={prof.user.nome} foto={prof.user.foto_url} ativo={prof.ativo} tamanho={44}/>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-semibold text-text break-words">{prof.user.nome}</h2>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <Chip tom={prof.role === 'profissional' ? 'neutro' : 'primario'}>{rotuloPapel(prof.role)}</Chip>
              {prof.ativo ? <Chip tom="ok">Ativa</Chip> : <Chip tom="off">Desativada</Chip>}
              {prof.tipo_contrato && <Chip>{rotuloContrato(prof.tipo_contrato)}</Chip>}
              {prof.role !== 'owner' && excecoes > 0 && (
                <Link href={`/configuracoes?aba=permissoes&membro=${prof.user_id}`} title={excecoesTitulo || undefined}
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] hover:underline"
                  style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                  <Shield size={11}/> {excecoes} {excecoes === 1 ? 'exceção' : 'exceções'}
                </Link>
              )}
            </div>
          </div>
          <button onClick={onFechar} aria-label="Fechar"
            className="w-8 h-8 rounded-lg flex items-center justify-center transition hover:bg-bg text-text-3 flex-shrink-0">
            <X size={16}/>
          </button>
        </div>

        {/* Contato */}
        {(prof.user.telefone || prof.user.email) && (
          <div className="px-5 pb-4 flex items-center gap-2 flex-wrap text-[12.5px] text-text-3">
            {prof.user.telefone && (
              <a href={`tel:${prof.user.telefone}`} className="inline-flex items-center gap-1.5 hover:text-text transition">
                <Phone size={13}/>{prof.user.telefone}
              </a>
            )}
            {contatos && (
              <a href={contatos.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${prof.user.nome.split(' ')[0]}`}
                className="inline-flex items-center gap-1.5 font-medium hover:underline" style={{ color: 'var(--color-green)' }}>
                <MessageCircle size={13}/> WhatsApp
              </a>
            )}
            {prof.user.email && <span className="break-words">{prof.user.email}</span>}
          </div>
        )}

        {/* Números do mês. No celular, atendimentos numa linha própria e os dois valores dividem a de baixo:
            em três colunas o valor em reais encostava na borda. Sem tabular-nums, que alarga ponto e vírgula. */}
        <div className="mx-5 rounded-[10px] border border-border grid grid-cols-2 sm:grid-cols-3">
          {[
            { l: 'Atendimentos', v: visiveis.producao ? <Secret>{prof.atendimentos_mes}</Secret> : '—' },
            { l: 'Faturado', v: visiveis.producao ? <Secret>{fmtBRL(prof.total_mes)}</Secret> : '—' },
            { l: 'Comissão', v: visiveis.comissao ? <Secret>{fmtBRL(prof.comissao_mes)}</Secret> : '—' },
          ].map((x, i) => (
            <div key={x.l} className={`px-3 py-2.5 min-w-0 border-border ${[
              'col-span-2 sm:col-span-1 flex items-baseline justify-between sm:block border-b sm:border-b-0',
              'sm:border-l',
              'border-l',
            ][i]}`}>
              <p className="text-[11.5px] text-text-3">{x.l}</p>
              <p className="text-[14.5px] font-semibold text-text whitespace-nowrap sm:mt-0.5">{x.v}</p>
            </div>
          ))}
        </div>
        <p className="px-5 pt-2 text-[11.5px] text-text-3">
          <span className="capitalize">{mes}</span> · comissão de <Secret>{prof.percentual_comissao}%</Secret> por atendimento
        </p>

        {/* Comissão a pagar */}
        <div className="px-5 pt-4">
          {prof.ativo && temPendente && podePagar && (
            <button onClick={handlePagar} disabled={pagando}
              className="press h-11 w-full rounded-lg text-on-solid text-[14px] font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ background: 'var(--color-primary)' }}>
              {pagando ? 'Registrando...' : <>Pagar <Secret>{fmtBRL(prof.comissao_pendente)}</Secret> do mês</>}
            </button>
          )}
          {prof.ativo && temPendente && !podePagar && (
            <p className="text-[13px] font-medium" style={{ color: 'var(--color-amber)' }}>
              <Secret>{fmtBRL(prof.comissao_pendente)}</Secret> de comissão a pagar no mês
            </p>
          )}
          {prof.ativo && visiveis.comissao && prof.comissao_pendente_anterior > 0 && (
            <Link href="/comissoes" className="block text-[12.5px] mt-2 hover:underline" style={{ color: 'var(--color-amber)' }}>
              + <Secret>{fmtBRL(prof.comissao_pendente_anterior)}</Secret> de meses anteriores — pague em Comissões
            </Link>
          )}
          {/* Sem comissoes.ver_todas a RLS esconde as comissões da colega: nunca "Comissão em dia" falso. */}
          {prof.ativo && !visiveis.comissao && (
            <p className="text-[12.5px] text-text-3">Comissão pendente: —</p>
          )}
          {prof.ativo && visiveis.comissao && !temPendente && prof.comissao_pendente_anterior === 0 && (
            <p className="text-[12.5px] font-medium inline-flex items-center gap-1.5" style={{ color: 'var(--color-green)' }}>
              <CheckCircle2 size={13}/> Comissão em dia
            </p>
          )}
        </div>

        {/* Ações */}
        {(podeGerenciar || (podeAlterarRole && prof.role !== 'owner')) && (
          <div className="p-5 pt-4 mt-4 border-t border-[var(--color-border-soft)] flex flex-col gap-2">
            {podeGerenciar && (
              <button onClick={onEditInfo} className={`${acao} text-text`}>
                <Edit3 size={14}/> Editar dados e comissão
              </button>
            )}
            {podeAlterarRole && prof.role !== 'owner' && (
              <button onClick={onAlterarRole} className={`${acao} text-text-2`}>
                <UserCog size={14}/> {prof.role === 'gestor' ? 'Rebaixar para profissional' : 'Promover a gestora'}
              </button>
            )}
            {podeGerenciar && (
              <button onClick={onToggle} className={acao}
                style={{ color: prof.ativo ? 'var(--color-rose)' : 'var(--color-green)' }}>
                {prof.ativo
                  ? <><PowerOff size={14}/> Desativar profissional</>
                  : <><Power size={14}/> Reativar profissional</>}
              </button>
            )}
          </div>
        )}
        {!(podeGerenciar || (podeAlterarRole && prof.role !== 'owner')) && <div className="h-5"/>}
      </div>
    </ModalTeclado>
  );
}

// ── Tela principal ────────────────────────────────────────────

/** Convites pendentes: convidadas que ainda não aceitaram (conta existente, sem vínculo). Um aviso de uma linha por convite. */
function ConvitesPendentesSecao({ convites, podeCancelar, onCancelar }: {
  convites: ConvitePendente[];
  /** Convite de gestora só a dona cancela. */
  podeCancelar: (c: ConvitePendente) => boolean;
  onCancelar: (c: ConvitePendente) => void;
}) {
  return (
    <section className={`${PAINEL} mb-4 overflow-hidden`} aria-label="Convites pendentes">
      <p className="px-4 pt-3 pb-1 text-[12.5px] font-medium text-text-3">
        Convites pendentes · {convites.length} aguardando aceite
      </p>
      <div className="divide-y divide-[var(--color-border-soft)]">
        {convites.map(c => (
          <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
            <Mail size={15} className="flex-shrink-0" style={{ color: 'var(--color-primary)' }}/>
            <p className="flex-1 min-w-0 text-[13px] text-text break-words">
              <span className="font-medium">{c.nome || c.email}</span>
              <span className="text-text-3"> · {c.nome ? `${c.email} · ` : ''}{rotuloPapelEquipe(c.role)} · {quandoHistoricoEquipe(c.criado_em)}</span>
            </p>
            {podeCancelar(c) && (
              <button type="button" onClick={() => onCancelar(c)}
                className="shrink-0 text-[13px] font-medium hover:underline" style={{ color: 'var(--color-primary)' }}>
                Cancelar
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Aba "Histórico": convites, desativações e mudanças de papel, comissão e contrato, paginada. */
function HistoricoEquipePainel({ linhas, profs, carregando, erro, temMais, onMais, onTentar }: {
  linhas: LinhaHistoricoEquipe[];
  profs: Profissional[];
  carregando: boolean;
  erro: string;
  temMais: boolean;
  onMais: () => void;
  onTentar: () => void;
}) {
  const nomes: Record<string, string> = {};
  for (const p of profs) if (p.user.nome) nomes[p.user_id] = p.user.nome;
  return (
    <div>
      {erro && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[10px] px-4 py-3 text-[13px]" style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
          <span>{erro}</span>
          <button onClick={onTentar} className="font-semibold underline shrink-0">Tentar de novo</button>
        </div>
      )}
      {carregando && linhas.length === 0 ? (
        <div className={`${PAINEL} p-4 flex flex-col gap-3`}>{[1,2,3,4].map(i => <Sk key={i} className="h-9 w-full"/>)}</div>
      ) : linhas.length === 0 && !erro ? (
        <div className={`${PAINEL} py-12 text-center text-[13px] text-text-3`}>Nada no histórico ainda.</div>
      ) : linhas.length > 0 && (
        <section className={`${PAINEL} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
          {linhas.map(l => (
            <div key={l.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-baseline sm:gap-4">
              <p className="flex-1 text-[13.5px] text-text">{descreverHistoricoEquipe(l, nomes)}</p>
              <p className="text-[12px] text-text-3 whitespace-nowrap">{quandoHistoricoEquipe(l.criado_em)}</p>
            </div>
          ))}
        </section>
      )}
      {temMais && (
        <button type="button" disabled={carregando} onClick={onMais}
          className="mt-3 w-full h-10 rounded-lg border border-border bg-surface text-text-2 text-[13.5px] font-medium hover:bg-bg transition disabled:opacity-50">
          {carregando ? 'Carregando...' : 'Mostrar mais'}
        </button>
      )}
    </div>
  );
}

export default function EquipePage() {
  const empresaAtiva = useEmpresaAtiva();
  const [profs,     setProfs]     = useState<Profissional[]>([]);
  const [buscaProf, setBuscaProf] = useState('');
  const [loading,   setLoading]   = useState(true);
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [modal,          setModal]          = useState(false);
  const [editandoInfo,   setEditandoInfo]   = useState<Profissional | null>(null);
  /** Profissional com o painel aberto (id: o painel acompanha a lista depois de salvar). */
  const [abertaId,       setAbertaId]       = useState<string | null>(null);
  const [confirmDesativar, setConfirmDesativar] = useState<Profissional | null>(null);
  const [meuUserId, setMeuUserId] = useState<string | null>(null);
  const [meuRole,   setMeuRole]   = useState<'owner' | 'gestor' | 'profissional'>('profissional');
  const [toast,     setToast]     = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [erroAcao,  setErroAcao]  = useState('');
  const reqRef = useRef(0);
  const [aba, setAba] = useState<'equipe' | 'historico'>('equipe');
  const [convites, setConvites] = useState<ConvitePendente[]>([]);
  const [cancelando, setCancelando] = useState<ConvitePendente | null>(null);
  const [cancelandoOcupado, setCancelandoOcupado] = useState(false);
  const cancelandoRef = useRef(false);
  const [historico, setHistorico] = useState<LinhaHistoricoEquipe[]>([]);
  const [histPagina, setHistPagina] = useState(0);
  const [histTemMais, setHistTemMais] = useState(false);
  const [histDisponivel, setHistDisponivel] = useState(true);
  const [histCarregando, setHistCarregando] = useState(false);
  const [histErro, setHistErro] = useState('');
  const histReq = useRef(0);
  const [cfgPerms,  setCfgPerms]  = useState<ConfigPermissoes>(configVazia());
  const { isOwner, papel, pode } = usePermissoes();
  // O selo leva à aba Permissões, que só dona/gestora enxergam (igual ao app).
  const veSeloExcecoes = isOwner || papel === 'gestor';
  const podeEquipe = pode('equipe.gerenciar');
  /** Convites pendentes e histórico: `equipe.gerenciar`; o histórico também é da dona. */
  const veConvites = podeEquipe;
  const veHistorico = (podeEquipe || isOwner) && histDisponivel;

  /** Uma página do histórico (0 = recarrega do início); só a última requisição aplica o resultado. */
  async function carregarHistorico(empId: string, pagina: number, cursor: ReturnType<typeof cursorHistoricoEquipe> = null) {
    const minha = ++histReq.current;
    setHistCarregando(true); setHistErro('');
    try {
      const r = await carregarHistoricoEquipe(supabase, empId, cursor);
      if (minha !== histReq.current) return;
      setHistDisponivel(r.disponivel);
      setHistPagina(pagina);
      setHistTemMais(r.temMais);
      setHistorico(prev => pagina === 0 ? r.linhas : [...prev, ...r.linhas]);
    } catch (e) {
      if (minha !== histReq.current) return;
      setHistErro(e instanceof Error ? e.message : 'Não foi possível carregar o histórico.');
    }
    if (minha === histReq.current) setHistCarregando(false);
  }

  async function carregarConvites(empId: string) {
    try { setConvites(await carregarConvitesPendentes(supabase, empId)); }
    catch (e) { setErroAcao(e instanceof Error ? e.message : 'Não foi possível carregar os convites pendentes.'); }
  }

  async function confirmarCancelarConvite() {
    const c = cancelando;
    if (!c || !empresaId || cancelandoRef.current) return;
    cancelandoRef.current = true;
    setCancelandoOcupado(true);
    try {
      await cancelarConvite(supabase, empresaId, c.id);
      setErroAcao('');
      setConvites(prev => prev.filter(x => x.id !== c.id));
      if (veHistorico) carregarHistorico(empresaId, 0);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível cancelar o convite.');
      await carregarConvites(empresaId);
    }
    cancelandoRef.current = false;
    setCancelandoOcupado(false);
    setCancelando(null);
  }

  function onConvitePendente(convite: ConvitePendente | null, mensagem: string) {
    setModal(false);
    showToast(mensagem);
    if (!empresaId) return;
    if (convite) setConvites(prev => [convite, ...prev.filter(c => c.id !== convite.id)]);
    else carregarConvites(empresaId);
    if (veHistorico) carregarHistorico(empresaId, 0);
  }

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 4000); }

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId, role: empresaAtiva.role };
      if (!membro) { setLoading(false); return; }
      setEmpresaId(membro.empresa_id);
      setMeuUserId(user.id);
      setMeuRole(membro.role as 'owner' | 'gestor' | 'profissional');
      await recarregar(membro.empresa_id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Carrega a equipe do mês atual (Brasília); só a última requisição aplica o resultado. */
  async function recarregar(empId: string) {
    const minha = ++reqRef.current;
    setLoading(true);
    setErroCarga('');
    try {
      const [lista, cfg] = await Promise.all([
        carregarEquipe(supabase, empId, chaveMesBRT(new Date())),
        // Se a migration 083 ainda não rodou, a Equipe segue funcionando sem o selo.
        carregarConfigPermissoes(supabase, empId).catch(() => configVazia()),
      ]);
      if (minha !== reqRef.current) return;
      setProfs(lista);
      setCfgPerms(cfg);
    } catch (e) {
      if (minha !== reqRef.current) return;
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar a equipe.');
    }
    if (minha === reqRef.current) setLoading(false);
    if (minha === reqRef.current && veConvites) carregarConvites(empId);
    if (minha === reqRef.current && (podeEquipe || isOwner)) carregarHistorico(empId, 0);
  }

  /** Grava ativo/inativo; a lista local só muda depois do sucesso. */
  async function gravarAtivo(prof: Profissional, ativo: boolean): Promise<boolean> {
    if (!empresaId) return false;
    try {
      await alterarAtivo(supabase, empresaId, prof.id, ativo);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return false;
    }
    setErroAcao('');
    setProfs(prev => prev.map(p => p.id === prof.id ? { ...p, ativo } : p));
    return true;
  }

  async function toggleAtivo(prof: Profissional) {
    if (prof.ativo) {
      setConfirmDesativar(prof);
      return;
    }
    await gravarAtivo(prof, true);
  }

  async function confirmarDesativar() {
    if (!confirmDesativar) return;
    await gravarAtivo(confirmDesativar, false);
    setConfirmDesativar(null);
  }

  async function alterarRole(prof: Profissional) {
    if (!empresaId || prof.role === 'owner') return;
    const novoRole = prof.role === 'gestor' ? 'profissional' : 'gestor';
    try {
      await alterarPapel(supabase, empresaId, prof.id, novoRole);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível trocar o papel.');
      return;
    }
    setErroAcao('');
    setProfs(prev => prev.map(p => p.id === prof.id ? { ...p, role: novoRole } : p));
  }

  /** Salvamento parcial: atualiza só nome/contato (e e-mail, se o login trocou) na lista e no modal aberto. */
  function salvarParcial(prof: Profissional, d: { nome: string; telefone: string; email: string | null }) {
    const atualiza = (p: Profissional): Profissional => ({
      ...p, user: { ...p.user, nome: d.nome, telefone: d.telefone || null, email: d.email ?? p.user.email },
    });
    setProfs(prev => prev.map(p => p.id === prof.id ? atualiza(p) : p));
    setEditandoInfo(p => p && p.id === prof.id ? atualiza(p) : p);
  }

  function salvarInfo(prof: Profissional, dados: { nome: string; telefone: string; email: string; comissao: number; tipoContrato: TipoContrato | null }) {
    setProfs(prev => prev.map(p =>
      p.id === prof.id ? {
        ...p,
        percentual_comissao: dados.comissao,
        tipo_contrato: dados.tipoContrato,
        user: { ...p.user, nome: dados.nome, telefone: dados.telefone || null, email: dados.email || null },
      } : p
    ));
    setEditandoInfo(null);
  }

  /** Pagar = só as pendentes do MÊS ATUAL (decisão do dono); as anteriores ficam para a tela Comissões. */
  async function pagarComissoesDoMes(prof: Profissional) {
    if (!empresaId || prof.ids_pendentes_mes.length === 0) return;
    const r = await pagarComissoes(supabase, empresaId, prof.ids_pendentes_mes);
    if (r.naoConfirmados.length > 0) {
      setErroAcao(r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL);
    }
    await recarregar(empresaId);
  }

  /** Readicionar quem já estava na lista mantém os números dela (faturado, pendentes) em vez de zerar. */
  function onProfSalva(nova: Profissional, mensagem?: string) {
    setProfs(prev => {
      const existe = prev.find(p => p.id === nova.id);
      if (!existe) return [...prev, nova];
      return prev.map(p => p.id === nova.id ? {
        ...nova,
        total_mes: existe.total_mes, atendimentos_mes: existe.atendimentos_mes, comissao_mes: existe.comissao_mes,
        comissao_pendente: existe.comissao_pendente, comissao_pendente_anterior: existe.comissao_pendente_anterior,
        ids_pendentes_mes: existe.ids_pendentes_mes,
      } : p);
    });
    setModal(false);
    if (mensagem) showToast(mensagem);
  }

  const profsVisiveis = filtrarPorBusca(profs, buscaProf, p => [p.user.nome, p.user.email]);
  const ativos   = profs.filter(p => p.ativo).length;
  const mesChave = chaveMesBRT(new Date());
  const mes      = rotuloMesAno(mesChave);
  const aberta   = abertaId ? profs.find(p => p.id === abertaId) ?? null : null;
  const th  = 'px-4 py-2.5 text-left text-[12px] font-medium text-text-3 whitespace-nowrap';
  const thR = `${th} !text-right`;
  const propsLinha = (p: Profissional) => ({
    prof: p,
    visiveis: numerosVisiveis(meuUserId, p.user_id, pode),
    excecoes: veSeloExcecoes ? contarExcecoes(cfgPerms, p.user_id, p.role) : 0,
    onAbrir: () => setAbertaId(p.id),
  });

  return (
    <div className="bm-page">
      {/* Toast de feedback */}
      {toast && (
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-green text-on-solid px-4 py-2.5 rounded-[10px] shadow-lg font-medium text-[13.5px] pointer-events-none">
          <CheckCircle2 size={16} strokeWidth={2.5}/> {toast}
        </div>
      )}

      {erroCarga && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[10px] px-4 py-3 text-[13px]" style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
          <span>{erroCarga}</span>
          <button onClick={() => empresaId && recarregar(empresaId)} className="font-semibold underline shrink-0">Tentar de novo</button>
        </div>
      )}
      {erroAcao && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[10px] px-4 py-3 text-[13px]" style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
          <span>{erroAcao}</span>
          <button onClick={() => setErroAcao('')} aria-label="Fechar aviso" className="shrink-0"><X size={14}/></button>
        </div>
      )}

      <CabecalhoTela titulo="Equipe" apoio={<><span className="capitalize">{mes}</span> · {ativos} {ativos === 1 ? 'profissional ativa' : 'profissionais ativas'}</>}
        acoesTopo={<>
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="icone"
            definicao={definicaoEquipe(mesChave)}
            getLinhas={() => profs.map(p => {
              const v = numerosVisiveis(meuUserId, p.user_id, pode);
              return { nome: p.user.nome, telefone: p.user.telefone ?? null, percentual: p.percentual_comissao,
                atendimentosMes: v.producao ? p.atendimentos_mes : null, totalMes: v.producao ? p.total_mes : null, ativo: p.ativo };
            })}
          />
          <span className="hidden md:contents"><BotaoCriar rotulo="Convidar profissional" onClick={() => setModal(true)} /></span>
        </>}>
        <div className="md:hidden ml-auto flex items-center gap-2">
          <BotaoCriar rotulo="Convidar" onClick={() => setModal(true)} />
        </div>
      </CabecalhoTela>

      {veHistorico && (
        <SmoothTabs variant="underline" className="mb-4" active={aba} onChange={k => setAba(k as 'equipe' | 'historico')}
          tabs={[{ key: 'equipe', label: 'Profissionais' }, { key: 'historico', label: 'Histórico' }]}/>
      )}

      {aba === 'historico' && veHistorico ? (
        <HistoricoEquipePainel
          linhas={historico} profs={profs} carregando={histCarregando} erro={histErro} temMais={histTemMais}
          onMais={() => empresaId && carregarHistorico(empresaId, histPagina + 1, cursorHistoricoEquipe(historico))}
          onTentar={() => empresaId && carregarHistorico(empresaId, 0)}/>
      ) : (<>
      {veConvites && convites.length > 0 && (
        <ConvitesPendentesSecao convites={convites} podeCancelar={(c) => podeCancelarConvite(c.role, isOwner)} onCancelar={setCancelando}/>
      )}

      {/* Lista */}
      {loading ? (
        <div className={`${PAINEL} p-4 flex flex-col gap-3`}>
          {[1,2,3,4].map(i => (
            <div key={i} className="flex items-center gap-3"><Sk className="w-8 h-8 rounded-full flex-shrink-0"/><Sk className="h-4 flex-1"/></div>
          ))}
        </div>
      ) : erroCarga && profs.length === 0 ? null : profs.length === 0 ? (
        <div className={`${PAINEL} flex flex-col items-center justify-center py-14 text-center`}>
          <UserCog size={24} className="mb-2" style={{ color: 'var(--color-ink4)' }}/>
          <p className="text-[14.5px] font-semibold text-text">Nenhuma profissional na equipe ainda</p>
          <button onClick={() => setModal(true)} className="mt-2 text-[13.5px] font-medium hover:underline" style={{ color: 'var(--color-primary)' }}>
            Convidar a primeira profissional
          </button>
        </div>
      ) : (
        <>
          {profs.length > 6 && (
            <BarraBusca valor={buscaProf} onChange={setBuscaProf} placeholder="Buscar profissional por nome ou e-mail" className="mb-3"/>
          )}
          {profsVisiveis.length === 0 ? (
            <div className={`${PAINEL} py-10 text-center text-[13px] text-text-3`}>Nenhuma profissional encontrada para “{buscaProf.trim()}”.</div>
          ) : (
            <section className={`${PAINEL} overflow-hidden`}>
              {/* Computador: tabela */}
              <table className="hidden lg:table w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className={th}>Profissional</th>
                    <th className={`hidden xl:table-cell ${th}`}>Papel</th>
                    <th className={`hidden xl:table-cell ${th}`}>Contrato</th>
                    <th className={thR}>Comissão</th>
                    <th className={`hidden xl:table-cell ${thR}`}>Atendimentos no mês</th>
                    <th className={thR}>Faturado no mês</th>
                    <th className={th}>Situação</th>
                    <th className="w-8"/>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-soft)]">
                  {profsVisiveis.map(p => <LinhaProf key={p.id} modo="tabela" {...propsLinha(p)}/>)}
                </tbody>
              </table>
              {/* Celular e telas médias: lista */}
              <div className="lg:hidden divide-y divide-[var(--color-border-soft)]">
                {profsVisiveis.map(p => <LinhaProf key={p.id} modo="lista" {...propsLinha(p)}/>)}
              </div>
            </section>
          )}
        </>
      )}

      {empresaId && pode('equipe.ver_acessos') && <UltimosAcessos empresaId={empresaId}/>}
      </>)}

      {aberta && (
        <PainelProf
          prof={aberta}
          mes={mes}
          excecoes={veSeloExcecoes ? contarExcecoes(cfgPerms, aberta.user_id, aberta.role) : 0}
          excecoesTitulo={veSeloExcecoes ? rotulosExcecoes(cfgPerms, aberta.user_id, aberta.role).join(', ') : ''}
          visiveis={numerosVisiveis(meuUserId, aberta.user_id, pode)}
          podeAlterarRole={meuRole === 'owner' && aberta.user_id !== meuUserId}
          podeGerenciar={podeGerenciarMembro({ isOwner, userId: meuUserId ?? '' }, podeEquipe, { role: aberta.role, userId: aberta.user_id })}
          onFechar={() => setAbertaId(null)}
          onEditInfo={() => setEditandoInfo(aberta)}
          onToggle={() => toggleAtivo(aberta)}
          onPagar={() => pagarComissoesDoMes(aberta)}
          onAlterarRole={() => alterarRole(aberta)}
        />
      )}

      {modal && empresaId && (
        <NovoProfModal empresaId={empresaId} isOwner={isOwner} onClose={() => setModal(false)} onSalvo={onProfSalva}
          onConvitePendente={onConvitePendente}/>
      )}

      <ConfirmDialog
        open={!!cancelando}
        title="Cancelar convite"
        message={`O convite para "${cancelando?.nome || cancelando?.email}" será cancelado e ela não poderá mais aceitá-lo.`}
        confirmLabel="Cancelar convite"
        variant="warning"
        loading={cancelandoOcupado}
        onConfirm={confirmarCancelarConvite}
        onCancel={() => { if (!cancelandoRef.current) setCancelando(null); }}
      />

      {editandoInfo && empresaId && (
        <EditInfoModal
          prof={editandoInfo}
          empresaId={empresaId}
          onClose={() => setEditandoInfo(null)}
          onSalvo={dados => salvarInfo(editandoInfo, dados)}
          onParcial={dados => salvarParcial(editandoInfo, dados)}/>
      )}

      <ConfirmDialog
        open={!!confirmDesativar}
        title="Desativar profissional"
        message={`"${confirmDesativar?.user.nome}" não aparecerá em novos agendamentos. Esta ação pode ser desfeita reativando o perfil.`}
        confirmLabel="Desativar"
        variant="warning"
        onConfirm={confirmarDesativar}
        onCancel={() => setConfirmDesativar(null)}
      />

    </div>
  );
}
