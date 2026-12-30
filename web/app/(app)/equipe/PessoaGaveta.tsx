'use client';

/**
 * Pessoa da equipe: contato, números do mês, comissão a pagar, comissão por atendimento, dados,
 * permissões, papel e situação. Editar acontece aqui mesmo; "Salvar" aparece quando algo muda.
 */
import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle, CalendarDays, CheckCircle2, HandCoins, Pencil, Phone, Power, PowerOff, Shield, UserCog,
} from 'lucide-react';
import { IconeWhats } from '@/components/IconeWhats';
import { Gaveta } from '@/components/Gaveta';
import { Retrato } from '@/components/Retrato';
import { Secret } from '@/components/privacy';
import { usePermissoes } from '@/components/PermissoesProvider';
import { useScrollLock } from '@/lib/useScrollLock';
import { avancarComEnter } from '@/lib/formNav';
import { maskPhone } from '@/lib/masks';
import { contatosCliente } from '@shared/clientes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { normalizarComissao, rotuloContrato, rotuloPapelEquipe, type TipoContrato } from '@shared/equipe';
import { CampoComissao } from './CampoComissao';
import { camposAlterados, primeiroNome, textoPercentual, type DadosPessoa, type Profissional, type Visiveis } from './tipos';

export function PessoaGaveta({
  prof, empresaId, mes, excecoes, excecoesTitulo, visiveis, veSelo, podeAlterarRole, podeGerenciar,
  onFechar, onSalvo, onParcial, onToggle, onPagar, onAlterarRole,
}: {
  prof: Profissional;
  empresaId: string;
  mes: string;
  /** Quantidade de exceções individuais de permissão desta pessoa. */
  excecoes: number;
  /** Rótulos das permissões em exceção. */
  excecoesTitulo?: string;
  visiveis: Visiveis;
  /** Só dona e gestora abrem a aba Permissões. */
  veSelo: boolean;
  podeAlterarRole: boolean;
  /** Editar dados/comissão e ativar/desativar — mesma regra da policy de UPDATE de empresa_membros. */
  podeGerenciar: boolean;
  onFechar: () => void;
  onSalvo: (dados: DadosPessoa) => void;
  /** Salvamento parcial: nome/contato gravados, comissão/contrato não. */
  onParcial: (dados: { nome: string; telefone: string; email: string | null }) => void;
  onToggle: () => void;
  onPagar: () => Promise<void>;
  onAlterarRole: () => void;
}) {
  useScrollLock();
  const { pode } = usePermissoes();
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar`.
  const podePagar = pode('comissoes.pagar');
  const [pagando, setPagando] = useState(false);
  const pagandoRef = useRef(false);

  const [editando, setEditando] = useState(false);
  const [nome,     setNome]     = useState(prof.user.nome);
  const [telefone, setTelefone] = useState(prof.user.telefone ?? '');
  const [email,    setEmail]    = useState(prof.user.email ?? '');
  const [comissao, setComissao] = useState(textoPercentual(prof.percentual_comissao));
  const [tipoContrato, setTipoContrato] = useState<TipoContrato | ''>(prof.tipo_contrato ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');
  const [erroEmail, setErroEmail] = useState(false);

  const temPendente = visiveis.comissao && prof.comissao_pendente > 0;
  const contatos = contatosCliente(prof.user.telefone);
  const mudou = nome !== prof.user.nome || telefone !== (prof.user.telefone ?? '') || email.trim() !== (prof.user.email ?? '').trim()
    || normalizarComissao(comissao.trim()) !== prof.percentual_comissao || (tipoContrato || null) !== prof.tipo_contrato;
  const chamada = primeiroNome(prof.user.nome);

  async function handlePagar() {
    // Ref (não só estado): dois cliques no mesmo frame nunca disparam dois pagamentos.
    if (pagandoRef.current) return;
    pagandoRef.current = true;
    setPagando(true);
    try { await onPagar(); } finally { pagandoRef.current = false; setPagando(false); }
  }

  function descartar() {
    setNome(prof.user.nome); setTelefone(prof.user.telefone ?? ''); setEmail(prof.user.email ?? '');
    setComissao(textoPercentual(prof.percentual_comissao)); setTipoContrato(prof.tipo_contrato ?? '');
    setErro(''); setErroEmail(false); setEditando(false);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim() || salvando) return;
    setErro(''); setErroEmail(false); setSalvando(true);

    const emailNovo = email.trim();
    const emailAntigo = (prof.user.email ?? '').trim();
    let res: Response;
    try {
      res = await fetch('/api/profissionais', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(camposAlterados(prof, empresaId, {
          nome: nome.trim(), telefone: telefone.trim() || null, emailNovo, emailAntigo, comissao, tipoContrato,
        })),
      });
    } catch {
      setSalvando(false);
      setErro('Sem resposta do servidor. Confira a internet e tente de novo.');
      return;
    }
    const json = await res.json().catch(() => ({}));
    setSalvando(false);
    if (!res.ok) {
      const msg: string = json.error ?? 'Erro ao salvar.';
      setErro(msg);
      setErroEmail(res.status === 409);
      if (res.status === 409) setEditando(true);
      // Salvamento parcial (400): nome e contato já foram gravados; a lista local acompanha.
      if (res.status === 400 && /salvos?, mas/.test(msg)) {
        const trocouEmail = /e-mail de login/.test(msg);
        onParcial({ nome: nome.trim(), telefone: telefone.trim(), email: trocouEmail ? emailNovo.toLowerCase() : null });
      }
      return;
    }

    const emailFinal = (emailNovo || emailAntigo).toLowerCase();
    const comissaoFinal = normalizarComissao(comissao.trim()) ?? prof.percentual_comissao;
    setNome(nome.trim()); setTelefone(telefone.trim()); setEmail(emailFinal); setComissao(textoPercentual(comissaoFinal));
    setEditando(false);
    onSalvo({
      nome: nome.trim(), telefone: telefone.trim(), email: emailFinal,
      comissao: comissaoFinal, tipoContrato: tipoContrato || null,
    });
  }

  return (
    <Gaveta titulo={prof.user.nome} rotulo="Dados da profissional" aoFechar={onFechar} focoNoFechar
      apoio={<>{rotuloPapelEquipe(prof.role)}{prof.tipo_contrato && `, ${rotuloContrato(prof.tipo_contrato)}`}</>}>
      <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
        <div className="gaveta-corpo">
          <div className="eq-pessoa">
            <Retrato nome={prof.user.nome} src={prof.user.foto_url} tam={64} equipe/>
            <div>
              <span className={`pc-selo ${prof.ativo ? 'verde' : ''}`}>{prof.ativo ? 'Ativa' : 'Desativada'}</span>
              {prof.user.email && <p>{prof.user.email}</p>}
              {prof.user.telefone && <a href={`tel:${prof.user.telefone}`}><Phone size={14}/>{prof.user.telefone}</a>}
            </div>
          </div>

          <div className="eq-atalhos">
            {contatos && (
              <a className="cmd-botao" href={contatos.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${chamada}`}>
                <IconeWhats tam={17}/> WhatsApp
              </a>
            )}
            {prof.ativo && visiveis.producao && (
              <Link className="cmd-botao" href={`/agenda?profissional=${prof.user_id}`} aria-label={`Abrir a agenda de ${chamada}`}><CalendarDays size={17}/> Agenda</Link>
            )}
            {podeGerenciar && (
              <button type="button" className="cmd-botao" aria-expanded={editando} onClick={() => (editando && !mudou ? setEditando(false) : setEditando(true))}>
                <Pencil size={17}/> Editar dados
              </button>
            )}
          </div>

          <div>
            <dl className="pc-numeros eq-numeros" style={{ '--n': 3 } as React.CSSProperties}>
              <div><dt>Faturado</dt><dd><b>{visiveis.producao ? <Secret>{fmtBRL(prof.total_mes)}</Secret> : '—'}</b></dd></div>
              <div><dt>Atendimentos</dt><dd><b>{visiveis.producao ? <Secret>{prof.atendimentos_mes}</Secret> : '—'}</b></dd></div>
              <div><dt>Comissão</dt><dd><b>{visiveis.comissao ? <Secret>{fmtBRL(prof.comissao_mes)}</Secret> : '—'}</b></dd></div>
            </dl>
            <p className="eq-legenda">Em {mes.toLowerCase()}{!podeGerenciar && <>, comissão de <Secret>{textoPercentual(prof.percentual_comissao)}%</Secret> por atendimento</>}.</p>
          </div>

          {/* Comissão a pagar. Sem comissoes.ver_todas a RLS esconde as comissões da colega: nunca "Comissão em dia" falso. */}
          {!visiveis.comissao && prof.ativo && <p className="eq-legenda">Comissão pendente: —</p>}
          {temPendente && (
            <div className="pc-nota ambar eq-pagamento">
              <HandCoins size={18}/>
              <span><Secret>{fmtBRL(prof.comissao_pendente)}</Secret> de comissão a pagar no mês.</span>
              {prof.ativo && podePagar
                ? <button type="button" className="cmd-botao pequeno" onClick={handlePagar} disabled={pagando}>{pagando ? 'Registrando...' : 'Pagar'}</button>
                : podePagar && <Link href="/comissoes">Pagar em Comissões</Link>}
            </div>
          )}
          {visiveis.comissao && prof.comissao_pendente_anterior > 0 && (
            <p className="pc-nota ambar">
              <HandCoins size={18}/>
              <span><Secret>{fmtBRL(prof.comissao_pendente_anterior)}</Secret> de meses anteriores. <Link href="/comissoes">Pagar em Comissões</Link></span>
            </p>
          )}
          {prof.ativo && visiveis.comissao && !temPendente && prof.comissao_pendente_anterior === 0 && (
            <p className="eq-em-dia"><CheckCircle2 size={16}/> Comissão em dia</p>
          )}

          {podeGerenciar && editando && (
            <div className="eq-dados">
              <label className="pc-campo">Nome
                <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome completo" required autoFocus autoComplete="off"/>
              </label>
              <label className="pc-campo">Telefone
                <input value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))} placeholder="(11) 99999-9999" type="tel" maxLength={15} autoComplete="off"/>
              </label>
              <label className="pc-campo">E-mail
                <input value={email} onChange={e => setEmail(e.target.value)} placeholder="email@exemplo.com" type="email" autoComplete="off" aria-invalid={erroEmail || undefined}/>
                <small>Trocar o e-mail troca também o login dela no app.</small>
              </label>
              {erro && erroEmail && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
              <label className="pc-campo">Tipo de contrato
                <select value={tipoContrato} onChange={e => setTipoContrato(e.target.value as TipoContrato | '')}>
                  <option value="">Sem informar</option>
                  <option value="pj">{rotuloContrato('pj')}</option>
                  <option value="clt">{rotuloContrato('clt')}</option>
                </select>
              </label>
            </div>
          )}

          {podeGerenciar && <CampoComissao valor={comissao} onChange={setComissao} apoio="Vale para os próximos atendimentos concluídos." disabled={salvando}/>}
          {erro && !erroEmail && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}

          {((veSelo && prof.role !== 'owner') || podeAlterarRole || podeGerenciar) && (
            <div className="eq-acoes">
              {veSelo && prof.role !== 'owner' && (
                <Link href={`/configuracoes?aba=permissoes&membro=${prof.user_id}`}>
                  <Shield size={18}/>
                  <span><b>Permissões</b><small>{excecoes > 0 ? `${excecoes} ${excecoes === 1 ? 'exceção' : 'exceções'}: ${excecoesTitulo}` : 'Iguais às do papel'}</small></span>
                </Link>
              )}
              {podeAlterarRole && prof.role !== 'owner' && (
                <button type="button" onClick={onAlterarRole}>
                  <UserCog size={18}/>
                  <span><b>{prof.role === 'gestor' ? 'Rebaixar para profissional' : 'Promover a gestora'}</b></span>
                </button>
              )}
              {podeGerenciar && (
                <button type="button" onClick={onToggle} className={prof.ativo ? 'perigo' : undefined}>
                  {prof.ativo ? <PowerOff size={18}/> : <Power size={18}/>}
                  <span><b>{prof.ativo ? 'Desativar profissional' : 'Reativar profissional'}</b></span>
                </button>
              )}
            </div>
          )}
        </div>
        {podeGerenciar && (editando || mudou) && (
          <div className="gaveta-pe">
            <button type="button" className="cmd-botao" onClick={descartar} disabled={salvando}>Cancelar</button>
            <button type="submit" className="cmd-botao cheio" disabled={salvando || !nome.trim() || !mudou}>{salvando ? 'Salvando...' : 'Salvar'}</button>
          </div>
        )}
      </form>
    </Gaveta>
  );
}
