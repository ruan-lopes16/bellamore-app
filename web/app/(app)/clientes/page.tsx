'use client';

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, ChevronRight, Users, MapPin } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import type { Cliente } from '@/types';
import { Sk } from '@/components/Skeleton';
import { maskPhone } from '@/lib/masks';
import { montarAniversario, diasNoMes, nomeClienteValido, erroTelefoneCliente, erroEmailCliente, serializarEndereco } from '@shared/clientes';
import {
  contarFiltros, filtrarClientes, agregarClientes, tagsDaLinha, textoUltimaVisita, textoListaVazia, dataUltimaVisita,
  ROTULO_FILTRO, ROTULO_SEGMENTO, FILTROS_CLIENTES,
  type Agregado, type ClienteBase, type FiltroClientes,
} from '@shared/clientes-segmentos';
import { carregarBaseClientes, type BaseClientes } from '@shared/clientes-consultas';
import { hojeBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { Secret } from '@/components/privacy';
import { mensagemErroBanco } from '@shared/erros';
import { avancarComEnter } from '@/lib/formNav';
import { ExportButton } from '@/components/ExportButton';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { definicaoClientes } from '@shared/exportacao/clientes';
import { usePermissoes } from '@/components/PermissoesProvider';

const supabase = createClient();


function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}

const inputClass = "w-full h-10 px-3.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";

// ── Modal ─────────────────────────────────────────────────────

function NovoClienteModal({ empresaId, onClose }: {
  empresaId: string; onClose: () => void;
}) {
  useScrollLock();
  const router   = useRouter();
  const [nome,     setNome]     = useState('');
  const [telefone, setTelefone] = useState('');
  const [email,    setEmail]    = useState('');
  const [nascMes,  setNascMes]  = useState('');
  const [nascDia,  setNascDia]  = useState('');
  const [obs,      setObs]      = useState('');
  const [logradouro,  setLogradouro]  = useState('');
  const [numero,      setNumero]      = useState('');
  const [bairro,      setBairro]      = useState('');
  const [complemento, setComplemento] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');
  const [sucesso,  setSucesso]  = useState<{ nome: string; id: string } | null>(null);

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (!nomeClienteValido(nome)) { setErro('O nome é obrigatório (mínimo 2 caracteres).'); return; }
    const erroTel = erroTelefoneCliente(telefone);
    if (erroTel) { setErro(erroTel); return; }
    const erroMail = erroEmailCliente(email);
    if (erroMail) { setErro(erroMail); return; }
    if (!!nascMes !== !!nascDia) { setErro('Escolha o mês e o dia do aniversário, ou deixe os dois em branco.'); return; }
    setSalvando(true);
    const data_nascimento = montarAniversario(nascMes, nascDia);
    const { data, error } = await supabase.from('clientes').insert({
      empresa_id: empresaId, nome: nome.trim(),
      telefone: telefone.trim() || null,
      email: email.trim() || null,
      data_nascimento,
      observacoes: obs.trim() || null,
      endereco: serializarEndereco({ logradouro, numero, bairro, complemento }),
    }).select().single();
    setSalvando(false);
    if (error) { setErro(mensagemErroBanco(error, 'cadastrar cliente')); return; }
    setSucesso({ nome: (data as Cliente).nome, id: (data as Cliente).id });
  }

  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => router.push(`/clientes/${sucesso.id}?aba=anamnese&editar=1`), 900);
    return () => clearTimeout(t);
  }, [sucesso]);

  if (sucesso) {
    return (
      <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm"/>
        <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-2.5 py-10 px-6">
          <div className="relative flex items-center justify-center" style={{ width: 64, height: 64 }}>
            <div className="bm-glow absolute inset-0 rounded-full blur-lg" style={{ background: 'var(--color-green-soft)' }}/>
            <div className="relative flex items-center justify-center rounded-full"
              style={{ width: 64, height: 64, background: 'var(--color-green-soft)', animation: 'bm-pop .5s cubic-bezier(.2,.9,.3,1) both' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" style={{ strokeDasharray: 30, strokeDashoffset: 30, animation: 'bm-draw .55s .3s ease forwards' }}/>
              </svg>
            </div>
          </div>
          <p className="text-[17px] font-semibold text-text">Cliente cadastrada!</p>
          <p className="text-sm text-text-2 truncate max-w-full">{sucesso.nome}</p>
          <p className="text-xs text-text-4">Indo para a ficha de anamnese...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-[17px] font-semibold text-text">Nova cliente</h2>
          <button onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition"><X size={16}/></button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="p-5 flex flex-col gap-3">
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Nome *</label>
            <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome completo" required className={inputClass}/>
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Telefone / WhatsApp *</label>
            <input value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))} placeholder="(11) 98765-4321" type="tel" maxLength={15} required className={inputClass}/>
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">E-mail</label>
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@exemplo.com" type="email" className={inputClass}/>
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Aniversário (opcional)</label>
            <div className="grid grid-cols-2 gap-2">
              <select value={nascMes} onChange={e => { const m = e.target.value; setNascMes(m); if (nascDia && Number(nascDia) > diasNoMes(m)) setNascDia(''); }} className={inputClass}>
                <option value="">Mês</option>
                {['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'].map((m, i) => (
                  <option key={i+1} value={String(i+1).padStart(2,'0')}>{m}</option>
                ))}
              </select>
              <select value={nascDia} onChange={e => setNascDia(e.target.value)} className={inputClass}>
                <option value="">Dia</option>
                {Array.from({ length: diasNoMes(nascMes) }, (_, i) => i + 1).map(d => (
                  <option key={d} value={String(d).padStart(2,'0')}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Observações internas (opcional)</label>
            <textarea value={obs} rows={3}
              onChange={e => setObs(e.target.value)}
              placeholder="Ex: preferências, restrições, como nos conheceu…"
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
          </div>
          <div className="border-t border-border pt-3">
            <p className="text-xs font-semibold text-text-3 uppercase tracking-wide mb-3 flex items-center gap-1.5">
              <MapPin size={12} strokeWidth={2}/> Endereço (opcional)
            </p>
            <div className="flex flex-col gap-3">
              <div>
                <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Logradouro</label>
                <input value={logradouro} onChange={e => setLogradouro(e.target.value)} placeholder="Rua, avenida, estrada..." className={inputClass}/>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Número</label>
                  <input value={numero} onChange={e => setNumero(e.target.value)} placeholder="Ex: 123" className={inputClass}/>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Bairro</label>
                  <input value={bairro} onChange={e => setBairro(e.target.value)} placeholder="Ex: Centro" className={inputClass}/>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">
                  Complemento <span className="text-text-4 normal-case font-normal">(opcional)</span>
                </label>
                <input value={complemento} onChange={e => setComplemento(e.target.value)} placeholder="Ap. 12, Bloco B..." className={inputClass}/>
              </div>
            </div>
          </div>
          {erro && <p className="text-red text-sm">{erro}</p>}
          <p className="text-xs text-text-4 -mt-1">
            Após cadastrar, você será direcionado para completar o perfil e preencher a anamnese.
          </p>
          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
            <button type="submit" disabled={salvando || !nomeClienteValido(nome)} className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-50">
              {salvando ? 'Cadastrando...' : 'Cadastrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Lista ─────────────────────────────────────────────────────

/** Cor de cada tag (pelo rótulo de `tagsDaLinha`). */
const COR_TAG: Record<string, { cor: string; bg: string }> = {
  [ROTULO_SEGMENTO.vip]:        { cor: 'var(--color-primary)', bg: 'var(--color-primary-soft)' },
  [ROTULO_SEGMENTO.recorrente]: { cor: 'var(--color-green)',   bg: 'var(--color-green-soft)' },
  [ROTULO_SEGMENTO.em_risco]:   { cor: 'var(--color-amber)',   bg: 'var(--color-amber-soft)' },
  [ROTULO_SEGMENTO.sumida]:     { cor: 'var(--color-rose)',    bg: 'var(--color-rose-soft)' },
  [ROTULO_SEGMENTO.nova]:       { cor: 'var(--color-ink2)',    bg: 'var(--color-bg2)' },
};
const COR_TAG_PADRAO = { cor: 'var(--color-ink3)', bg: 'var(--color-bg2)' };

/** Quantas linhas a lista mostra de cada vez ("Carregar mais"). */
const PASSO_LISTA = 50;

/** Tags da linha (segmentos ou "Arquivada"), por `tagsDaLinha`. */
function Tags({ cliente, agregado, hojeChave, max, vazio = true }: { cliente: ClienteBase; agregado: Agregado | undefined; hojeChave: string; max?: number; vazio?: boolean }) {
  const tags = tagsDaLinha(cliente, agregado, hojeChave).slice(0, max);
  if (tags.length === 0) return vazio ? <span className="text-[12px] text-text-4">—</span> : null;
  return (
    <>
      {tags.map(t => {
        const { cor, bg } = COR_TAG[t] ?? COR_TAG_PADRAO;
        return (
          <span key={t} className="flex-shrink-0 text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] whitespace-nowrap" style={{ color: cor, background: bg }}>
            {t}
          </span>
        );
      })}
    </>
  );
}

function Avatar({ nome, tam = 32 }: { nome: string; tam?: number }) {
  return (
    <span className="rounded-full flex items-center justify-center font-semibold flex-shrink-0"
      style={{ width: tam, height: tam, fontSize: tam > 32 ? 13 : 11.5, background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
      {iniciais(nome)}
    </span>
  );
}

/** Colunas da tabela (desktop): cliente, última visita, atendimentos, total gasto, situação, seta. */
const GRADE_TABELA = 'grid grid-cols-[minmax(0,2.2fr)_104px_104px_124px_minmax(0,1.3fr)_16px] items-center gap-4';

export default function ClientesPage() {
  const empresaAtiva = useEmpresaAtiva();
  const router    = useRouter();
  const { pode } = usePermissoes();
  const [base,      setBase]      = useState<BaseClientes | null>(null);
  const [erroCarga, setErroCarga] = useState('');
  const [busca,     setBusca]     = useState('');
  const [filtro,    setFiltro]    = useState<FiltroClientes>('todas');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [modal,     setModal]     = useState(false);
  const [limite,    setLimite]    = useState(PASSO_LISTA);
  const loading = base === null && !erroCarga;
  const hojeChave = hojeBRT();

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { setErroCarga('Sessão expirada. Entre de novo.'); return; }
        // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
        const membro = { empresa_id: empresaAtiva.empresaId };
        setEmpresaId(membro.empresa_id);
        setBase(await carregarBaseClientes(supabase, membro.empresa_id));
      } catch (e) {
        setErroCarga(mensagemErroBanco(e as { message?: string }, 'carregar as clientes'));
      }
    })();
  }, []);

  // Nova busca ou novo filtro voltam para o começo da lista.
  useEffect(() => { setLimite(PASSO_LISTA); }, [busca, filtro]);

  const agregados = useMemo(
    () => (base ? agregarClientes(base.atendimentos, base.extras, base.vendas) : new Map<string, Agregado>()),
    [base],
  );
  const contagem = useMemo(
    () => (base ? contarFiltros(base.clientes, agregados, hojeChave) : null),
    [base, agregados, hojeChave],
  );
  const filtrados = useMemo(
    () => (base ? filtrarClientes(base.clientes, agregados, filtro, busca, hojeChave) : []),
    [base, agregados, filtro, busca, hojeChave],
  );
  const visiveis = filtrados.slice(0, limite);

  // Linha de filtros com contagem (os 6 cartões de segmento viraram estes filtros no redesign).
  const filtros = FILTROS_CLIENTES.map(f => ({ key: f, label: ROTULO_FILTRO[f], n: contagem ? contagem[f] : null }));

  const abrir = (id: string) => router.push(`/clientes/${id}`);

  return (
    <div className="bm-page">
      {/* Header (padrão do dono, 2026-12): olho e Exportar no canto; busca e "+ Nova cliente" na linha 2. */}
      <CabecalhoTela titulo="Clientes" acoesTopo={
        <ExportButton
          disabled={loading || !!erroCarga}
          variant="icone"
          definicao={definicaoClientes()}
          getLinhas={() => filtrados.map(c => ({ nome: c.nome, telefone: c.telefone ?? null, email: c.email ?? null, dataNascimento: c.data_nascimento ?? null, criadoEm: c.created_at }))}
        />
      }>
        <div className="relative flex-1 min-w-[220px] sm:max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-4 pointer-events-none" strokeWidth={2}/>
          <input value={busca} onChange={e => setBusca(e.target.value)}
            placeholder="Buscar por nome, telefone ou e-mail"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-border bg-surface text-[13.5px] text-text placeholder:text-text-4 focus:outline-none focus:border-accent transition"/>
        </div>
        {pode('clientes.cadastrar') && (
          <div className="ml-auto"><BotaoCriar rotulo="Nova cliente" onClick={() => setModal(true)}/></div>
        )}
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="rounded-[10px] px-4 py-3 mb-4 text-[13.5px]" style={{ background: 'var(--color-rose-soft)', border: '1px solid var(--color-border)', color: 'var(--color-rose)' }}>
          {erroCarga} Os números ficam em &quot;—&quot; até carregar de novo.
        </div>
      )}

      {/* Filtros com contagem */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap mb-4" role="tablist" aria-label="Filtrar clientes">
        {filtros.map(({ key, label, n }) => {
          const on = filtro === key;
          return (
            <button key={key} type="button" role="tab" aria-selected={on} onClick={() => setFiltro(key)}
              className={`flex-shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition ${
                on ? 'text-white border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'
              }`}
              style={on ? { background: 'var(--color-primary)' } : undefined}>
              {label}
              <span className={`tabular-nums text-[12px] ${on ? 'text-white/75' : 'text-text-4'}`}>{n ?? '—'}</span>
            </button>
          );
        })}
      </div>

      {/* Lista */}
      {loading ? (
        <div className="rounded-[10px] border border-border bg-surface divide-y divide-[var(--color-border-soft)]">
          {[1,2,3,4,5,6].map(i => (
            <div key={i} className="px-4 py-3 flex items-center gap-3">
              <Sk className="w-8 h-8 rounded-full flex-shrink-0"/>
              <div className="flex-1 flex flex-col gap-1.5"><Sk className="h-3.5 w-40"/><Sk className="h-3 w-24"/></div>
              <Sk className="h-3.5 w-20"/>
            </div>
          ))}
        </div>
      ) : !base ? null : filtrados.length === 0 ? (
        <div className="rounded-[10px] border border-border bg-surface px-6 py-12 text-center">
          <Users size={28} className="mx-auto mb-3 text-text-4" strokeWidth={1.5}/>
          <p className="text-[14px] text-text-3 mb-2">{textoListaVazia(filtro, busca)}</p>
          {!busca && filtro === 'todas' && pode('clientes.cadastrar') && (
            <button onClick={() => setModal(true)} className="text-[13px] font-semibold text-primary hover:underline">
              + Cadastrar a primeira cliente
            </button>
          )}
        </div>
      ) : (
        <section className="rounded-[10px] border border-border bg-surface overflow-hidden">
          {/* Cabeçalho da tabela (desktop) */}
          <div className={`hidden md:grid ${GRADE_TABELA} px-4 h-10 border-b border-border text-[12px] font-medium text-text-3`}>
            <span>Cliente</span>
            <span>Última visita</span>
            <span className="text-right">Atendimentos</span>
            <span className="text-right">Total gasto</span>
            <span>Situação</span>
            <span/>
          </div>
          <div className="divide-y divide-[var(--color-border-soft)]">
            {visiveis.map(c => {
              const ag = agregados.get(c.id);
              const ultimaVisita = ag?.ultimaVisita;
              const totalGasto = ag?.totalGasto ?? 0;
              return (
                <button key={c.id} type="button" onClick={() => abrir(c.id)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[var(--color-bg)] transition-colors">
                  {/* Desktop: linha da tabela */}
                  <div className={`hidden md:grid ${GRADE_TABELA}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar nome={c.nome}/>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-text truncate">{c.nome}</p>
                        <p className="text-[12px] text-text-3 truncate tabular-nums">{c.telefone || c.email || '—'}</p>
                      </div>
                    </div>
                    <span className="text-[13px] text-text-2 tabular-nums">{dataUltimaVisita(ultimaVisita)}</span>
                    <span className="text-[13px] text-text-2 tabular-nums text-right">{ag?.atendimentos ?? 0}</span>
                    <span className="text-[13px] text-text text-right whitespace-nowrap"><Secret>{formatarMoeda(totalGasto)}</Secret></span>
                    <div className="flex items-center gap-1 flex-wrap min-w-0"><Tags cliente={c} agregado={ag} hojeChave={hojeChave}/></div>
                    <ChevronRight size={15} className="text-text-4" strokeWidth={2}/>
                  </div>
                  {/* Celular: nome e última visita à esquerda, gasto e situação à direita */}
                  <div className="md:hidden flex items-center gap-3">
                    <Avatar nome={c.nome} tam={36}/>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-text truncate">{c.nome}</p>
                      <p className="text-[12px] text-text-3 truncate">{textoUltimaVisita(ultimaVisita)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className="text-[13px] font-semibold text-text whitespace-nowrap"><Secret>{formatarMoeda(totalGasto)}</Secret></span>
                      <div className="flex gap-1"><Tags cliente={c} agregado={ag} hojeChave={hojeChave} max={1} vazio={false}/></div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between px-4 h-11 border-t border-border text-[12.5px]">
            <span className="text-text-3 tabular-nums">Mostrando {visiveis.length} de {filtrados.length}</span>
            {visiveis.length < filtrados.length && (
              <button type="button" onClick={() => setLimite(l => l + PASSO_LISTA)} className="font-semibold text-primary hover:underline">
                Carregar mais
              </button>
            )}
          </div>
        </section>
      )}

      {modal && empresaId && (
        <NovoClienteModal empresaId={empresaId} onClose={() => setModal(false)}/>
      )}
    </div>
  );
}
