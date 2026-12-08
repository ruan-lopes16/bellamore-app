'use client';

/**
 * @file comissoes/ComissoesGestorView.tsx
 * Comissões da equipe. Fonte, períodos e regras ÚNICOS, os mesmos do app
 * (mobile/app/(empresa)/comissoes.tsx): carregarComissoesDoPeriodo (created_at
 * em Brasília), PERIODOS_COMISSAO, @shared/comissoes. "Pagar" = só as
 * pendentes do período exibido.
 */
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight, Banknote, CircleCheck, X, ChevronDown } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { usePermissoes } from '@/components/PermissoesProvider';
import { ExportButton } from '@/components/ExportButton';
import { BarraBusca } from '@/components/BarraBusca';
import { casaBusca, filtrarPorBusca } from '@shared/busca';
import { definicaoComissoes, type LinhaComissao } from '@shared/exportacao/comissoes';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import {
  PERIODOS_COMISSAO, limitesPeriodoComissao, rotuloPeriodoComissao, hojeBRT, somarDias, diaDaSemana,
  diasEntre, DIAS_SEMANA_ABREV, horaBRT, chaveDiaBRT, rotuloDataBR, type PeriodoComissao,
} from '@shared/periodos';
import {
  normalizarComissoes, resumoComissoes, comissoesPorProfissional, agruparComissoesPorData, filtrarComissoes,
  rotuloPercentualComissao, FILTROS_COMISSAO, MENSAGEM_PAGAMENTO_PARCIAL, type ComissaoItem, type FiltroComissao,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

const supabase = createClient();

function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}
function avatarGradient(nome: string) {
  let h = 0;
  for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) % 360;
  return `linear-gradient(140deg, oklch(0.55 0.16 ${h}), oklch(0.42 0.17 ${h}))`;
}


/** Bruto (valor do serviço) das comissões listadas — soma em centavos. */
function brutoDe(itens: { valorServico: number }[]): number {
  return Math.round(itens.reduce((t, c) => t + Math.round(c.valorServico * 100), 0)) / 100;
}

export default function ComissoesGestorView() {
  const empresaAtiva = useEmpresaAtiva();
  const { pode } = usePermissoes();
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar` (ver_todas só lista).
  const podePagar = pode('comissoes.pagar');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [itens, setItens] = useState<ComissaoItem[]>([]);
  const [erroCarga, setErroCarga] = useState('');
  const [categoriasCustom, setCategoriasCustom] = useState<CategoriaCustom[]>([]);
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  const [buscaCom, setBuscaCom] = useState('');
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [pagando, setPagando] = useState<string | null>(null);
  useScrollLock(!!pagando);
  const [salvando, setSalvando] = useState(false);
  const [toast, setToast] = useState('');
  const [toastErro, setToastErro] = useState('');
  const reqRef = useRef(0);

  const hoje = hojeBRT();
  const limites = useMemo(() => limitesPeriodoComissao(periodo, hoje, deslocamento), [periodo, hoje, deslocamento]);
  const periodoLabel = rotuloPeriodoComissao(periodo, limites);
  // Nunca navega para o futuro: com deslocamento 0 a seta "próximo" fica desabilitada.
  const podeAvancar = deslocamento < 0;
  // Faixa domingo–sábado do modo Dia
  const semana = useMemo(() => {
    const domingo = somarDias(limites.startDate, -diaDaSemana(limites.startDate));
    return Array.from({ length: 7 }, (_, i) => somarDias(domingo, i));
  }, [limites.startDate]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const data = { empresa_id: empresaAtiva.empresaId };
      if (data) setEmpresaId(data.empresa_id);
    })();
  }, []);

  const fetchData = useCallback(async () => {
    if (!empresaId) return;
    const req = ++reqRef.current;
    setLoading(true);
    setErroCarga('');
    try {
      const [rows, rCat] = await Promise.all([
        carregarComissoesDoPeriodo(supabase, empresaId, limites),
        supabase.from('categorias_servico').select('*').eq('empresa_id', empresaId).order('nome'),
      ]);
      if (rCat.error) throw new Error(rCat.error.message);
      if (req !== reqRef.current) return;   // resposta velha
      setItens(normalizarComissoes(rows));
      setCategoriasCustom((rCat.data ?? []) as CategoriaCustom[]);
    } catch (e) {
      if (req !== reqRef.current) return;
      setItens([]);
      setErroCarga((e as Error).message || 'erro desconhecido');
    }
    if (req === reqRef.current) setLoading(false);
  }, [empresaId, limites]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setExpandidos(new Set()); }, [periodo, deslocamento]);

  const profissionais = useMemo(() => comissoesPorProfissional(itens), [itens]);
  // Busca: nome da profissional mostra todas as linhas dela; senão filtra as linhas por cliente/serviço.
  const visiveis = useMemo(() => profissionais
    .map(prof => {
      const doFiltro = filtrarComissoes(prof.itens, filtro);
      const list = casaBusca(buscaCom, prof.nome) ? doFiltro : filtrarPorBusca(doFiltro, buscaCom, c => [c.clienteNome, c.servicoNome]);
      return { prof, list };
    })
    .filter(x => x.list.length > 0), [profissionais, filtro, buscaCom]);
  const resumo = useMemo(() => resumoComissoes(itens), [itens]);

  function toggleExpand(id: string) {
    setExpandidos(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  /** Paga só as pendentes do período exibido; nunca marca linhas que o banco não confirmou. */
  async function marcarPago(profId: string) {
    const prof = profissionais.find(p => p.profissionalId === profId);
    if (!empresaId || !prof || prof.idsPendentes.length === 0) return;
    setSalvando(true);
    const r = await pagarComissoes(supabase, empresaId, prof.idsPendentes);
    setSalvando(false);
    setPagando(null);
    if (r.naoConfirmados.length > 0) {
      setToastErro(r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL);
      setTimeout(() => setToastErro(''), 4000);
    } else {
      setToast('Pagamento registrado!');
      setTimeout(() => setToast(''), 2500);
    }
    fetchData();
  }

  const exportRows: LinhaComissao[] = itens.map(c => ({
    profissional: c.profissionalNome,
    dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm),
    servico: c.servicoNome,
    valorServico: c.valorServico,
    percentual: c.percentual,
    comissao: c.valorComissao,
    pago: c.status === 'pago',
  }));


  const exportar = (
    <ExportButton
      disabled={loading || !!erroCarga}
      variant="icone"
      definicao={definicaoComissoes(periodoLabel)}
      getLinhas={() => exportRows}
    />
  );
  return (
    <div className="bm-page">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-green text-white text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 pointer-events-none"
          style={{ animation: 'bm-pop .35s cubic-bezier(.2,.85,.3,1)' }}>
          <CircleCheck size={15} strokeWidth={3}/>{toast}
        </div>
      )}

      {toastErro && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-red text-white text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg max-w-[90vw] text-center pointer-events-none"
          style={{ animation: 'bm-pop .35s cubic-bezier(.2,.85,.3,1)' }}>
          {toastErro}
        </div>
      )}

      <CabecalhoTela rotulo="Equipe" titulo="Comissões" className="!mb-3" />

      {/* Tabs de período */}
      <div className="flex gap-1.5 mb-3 overflow-x-auto -mr-4 pr-4 sm:mr-0 sm:pr-0" style={{ scrollbarWidth: 'none' }}>
        {PERIODOS_COMISSAO.map(p => (
          <button key={p.key} type="button"
            onClick={() => { setPeriodo(p.key); setDeslocamento(0); }}
            className="press h-8 px-3 rounded-full text-xs flex-shrink-0 transition"
            style={periodo === p.key
              ? { background: 'var(--color-primary)', color: '#fff', fontWeight: 700 }
              : { background: 'transparent', color: 'var(--color-ink3)', fontWeight: 600 }}>
            {p.label}
          </button>
        ))}
      </div>

      {/* Navegação de data */}
      {periodo === 'dia' ? (
        <div className="flex items-center justify-center gap-2 mb-5">
          <div className="bg-surface border border-border rounded-[20px] py-3 px-2 sm:px-4 overflow-x-auto">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button onClick={() => setDeslocamento(x => x - 1)}
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-text-3 hover:bg-bg transition flex-shrink-0">
                <ChevronLeft size={16}/>
              </button>
              <div className="flex gap-0.5 sm:gap-1">
                {semana.map((d) => {
                  const sel = d === limites.startDate;
                  const hj  = d === hoje;
                  const fut = d > hoje;
                  return (
                    <button key={d}
                      onClick={() => !fut && setDeslocamento(diasEntre(hoje, d))}
                      disabled={fut}
                      className="press flex flex-col items-center rounded-[14px] py-2.5 w-9 sm:w-11 flex-shrink-0 disabled:opacity-30"
                      style={{ background: sel ? 'var(--color-primary)' : 'transparent', transition: 'all 0.15s' }}>
                      <span style={{ fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', marginBottom: 4, fontFamily: 'var(--font-sans)', color: sel ? 'rgba(255,255,255,0.7)' : 'var(--color-ink4)' }}>
                        {DIAS_SEMANA_ABREV[diaDaSemana(d)]}
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-sans)', color: sel ? '#fff' : hj ? 'var(--color-accent)' : 'var(--color-ink2)' }}>
                        {Number(d.slice(8, 10))}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button onClick={() => podeAvancar && setDeslocamento(x => x + 1)}
                disabled={!podeAvancar}
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-text-3 hover:bg-bg transition flex-shrink-0 disabled:opacity-30">
                <ChevronRight size={16}/>
              </button>
            </div>
          </div>
          {exportar}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 mb-5">
          <SeletorMes rotulo={periodoLabel}
            onAnterior={() => setDeslocamento(x => x - 1)}
            onSeguinte={podeAvancar ? () => setDeslocamento(x => x + 1) : null}/>
          {exportar}
        </div>
      )}

      {erroCarga && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-xl border border-red/30 bg-red/5 text-sm text-red">
          Não foi possível carregar as comissões: {erroCarga}
        </div>
      )}

      {/* Resumo */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        {[
          { label: 'Total',    val: resumo.total,    cor: 'var(--color-primary)' },
          { label: 'Pendente', val: resumo.pendente, cor: 'var(--color-amber)'   },
          { label: 'Pago',     val: resumo.pago,     cor: 'var(--color-green)'   },
        ].map(s => (
          <div key={s.label} className="bg-surface border border-border rounded-2xl p-3 sm:p-4 min-w-0"
            style={{ boxShadow: '0 1px 4px rgba(44,23,80,0.04)' }}>
            <p className="text-[10px] font-bold uppercase tracking-widest mb-2 truncate" style={{ color: 'var(--color-ink4)' }}>{s.label}</p>
            <p className="text-sm sm:text-lg font-bold leading-tight break-words" style={{ color: s.cor, letterSpacing: '-0.02em' }}>
              {loading || erroCarga ? '—' : <Secret>{fmtBRL(s.val)}</Secret>}
            </p>
          </div>
        ))}
      </div>

      <BarraBusca valor={buscaCom} onChange={setBuscaCom} placeholder="Buscar por profissional, cliente ou serviço" className="mb-4"/>

      {/* Filtros */}
      <div className="flex gap-2 mb-5">
        {FILTROS_COMISSAO.map(f => (
          <button key={f.key} onClick={() => setFiltro(f.key)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
              filtro === f.key
                ? 'bg-primary text-white border-primary'
                : 'bg-surface text-text-3 border-border hover:border-accent/40'
            }`}>
            {f.label}
          </button>
        ))}
      </div>

      {/* Lista */}
      {loading ? (
        <div className="flex flex-col gap-3">
          {[1, 2].map(i => (
            <div key={i} className="bg-surface border border-border rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <Sk className="w-10 h-10 rounded-xl flex-shrink-0"/>
                <div className="flex-1"><Sk className="h-4 w-28 mb-1.5"/><Sk className="h-3 w-16"/></div>
                <Sk className="h-6 w-10"/>
                <Sk className="h-6 w-20"/>
                <Sk className="h-5 w-5 rounded"/>
              </div>
            </div>
          ))}
        </div>
      ) : erroCarga ? null : profissionais.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Banknote size={28} className="mb-3" style={{ color: 'var(--color-ink4)' }}/>
          <h2 className="font-serif text-xl mb-1" style={{ color: 'var(--color-ink)' }}>Sem comissões</h2>
          <p className="text-sm" style={{ color: 'var(--color-ink3)' }}>Nenhum atendimento concluído no período.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {buscaCom.trim() && visiveis.length === 0 && (
            <p className="text-center py-10 text-sm" style={{ color: 'var(--color-ink3)' }}>Nada encontrado para “{buscaCom.trim()}”.</p>
          )}
          {visiveis.map(({ prof, list }) => {

            const expanded    = expandidos.has(prof.profissionalId);
            const temPendente = prof.pendente > 0;
            const groups      = agruparComissoesPorData(list, periodo);

            return (
              <div key={prof.profissionalId}
                className="bg-surface border border-border rounded-2xl overflow-hidden"
                style={{ boxShadow: '0 1px 4px rgba(44,23,80,0.04)' }}>

                {/* Card: nome inteiro, números do período e "Pagar R$ X" largo */}
                <div className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
                  <button type="button" aria-expanded={expanded}
                    onClick={() => toggleExpand(prof.profissionalId)}
                    className="w-full flex items-start gap-3 text-left transition hover:opacity-80 lg:w-64 lg:flex-shrink-0 lg:items-center">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                      style={{ background: avatarGradient(prof.nome) }}>
                      {iniciais(prof.nome)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold leading-snug" style={{ color: 'var(--color-ink)' }}>{prof.nome}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--color-ink3)' }}>
                        {prof.atendimentos} atend.{prof.percentual !== null && <> · {rotuloPercentualComissao(prof.percentual)} de comissão</>}
                      </p>
                    </div>
                    <ChevronDown size={16} className="mt-1 flex-shrink-0 lg:hidden" style={{ color: 'var(--color-ink4)', transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'none' }}/>
                  </button>

                  <div className="grid grid-cols-3 gap-2 px-3 py-2.5 rounded-xl lg:flex-1 lg:min-w-0" style={{ background: 'var(--color-bg)' }}>
                    {[
                      { label: 'Bruto',    val: brutoDe(prof.itens), cor: 'var(--color-primary)' },
                      { label: 'Comissão', val: prof.total,          cor: 'var(--color-ink)' },
                      { label: 'Pendente', val: prof.pendente,       cor: prof.pendente > 0 ? 'var(--color-amber)' : 'var(--color-green)' },
                    ].map(n => (
                      <div key={n.label} className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--color-ink4)' }}>{n.label}</p>
                        <p className="text-sm font-bold mt-1 tabular-nums whitespace-nowrap" style={{ color: n.cor }}><Secret>{fmtBRL(n.val)}</Secret></p>
                      </div>
                    ))}
                  </div>

                  {/* No desktop, a ação ocupa uma coluna fixa para os cards ficarem alinhados */}
                  <div className={`${temPendente && podePagar ? 'flex' : 'hidden lg:flex'} items-center gap-3 lg:w-56 lg:flex-shrink-0 lg:justify-end`}>
                    {temPendente && podePagar && (
                      <button type="button" onClick={() => setPagando(prof.profissionalId)}
                        className="press h-11 w-full flex items-center justify-center gap-2 rounded-xl text-white text-sm font-bold hover:opacity-90 transition lg:h-10 lg:flex-1 lg:px-4"
                        style={{ background: 'var(--color-green)' }}>
                        <Banknote size={16} strokeWidth={2}/>Pagar <Secret>{fmtBRL(prof.pendente)}</Secret>
                      </button>
                    )}
                    {!temPendente && (
                      <span className="hidden lg:flex items-center gap-1.5 px-3 h-10 rounded-xl text-xs font-bold"
                        style={{ background: 'var(--color-green-soft)', color: 'var(--color-green)' }}>
                        <CircleCheck size={13} strokeWidth={2}/>Tudo pago
                      </span>
                    )}
                    <button type="button" aria-label={expanded ? 'Recolher atendimentos' : 'Ver atendimentos'}
                      onClick={() => toggleExpand(prof.profissionalId)}
                      className="hidden lg:flex w-10 h-10 rounded-xl items-center justify-center flex-shrink-0 transition hover:bg-bg">
                      <ChevronDown size={16} style={{ color: 'var(--color-ink4)', transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'none' }}/>
                    </button>
                  </div>
                </div>

                {/* Detalhe expandido */}
                <div style={{ display: 'grid', gridTemplateRows: expanded ? '1fr' : '0fr', transition: 'grid-template-rows 0.22s ease' }}>
                  <div className="overflow-hidden">
                  <div className="border-t border-border">
                    {groups.map(group => (
                      <div key={group.chave}>
                        {/* Cabeçalho de dia/mês */}
                        {periodo !== 'dia' && (
                          <div className="px-4 py-2 border-b border-border" style={{ background: 'var(--color-bg)' }}>
                            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--color-ink4)' }}>
                              {group.rotulo}
                            </p>
                          </div>
                        )}

                        {group.itens.map((c, i) => {
                          const r   = resolverCategoriaServico(c.servicoCategoria, c.servicoCategoriaId, categoriasCustom);
                          const cor = r.cor;
                          const bg  = r.bg;
                          return (
                            <div key={c.id}
                              className={`flex items-center gap-3 px-4 py-3 ${i < group.itens.length - 1 ? 'border-b border-border' : ''}`}>
                              <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                                style={{ background: bg }}>
                                {r.iconeCustom
                                  ? <CategoriaIconCustom name={r.iconeCustom} size={15} color={cor}/>
                                  : <CategoriaIcon categoria={r.iconeBuiltin ?? 'outros'} size={15} color={cor}/>}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold truncate" style={{ color: 'var(--color-ink)' }}>
                                  {c.servicoNome}
                                </p>
                                <p className="text-[10px]" style={{ color: 'var(--color-ink3)' }}>
                                  {c.clienteNome && <>{c.clienteNome} · </>}<Secret>bruto {fmtBRL(c.valorServico)} × {c.percentual}%</Secret>
                                  {c.dataAtendimento && (
                                    <span className="ml-1.5 opacity-60">
                                      {horaBRT(c.dataAtendimento)}
                                    </span>
                                  )}
                                </p>
                              </div>
                              <div className="text-right flex-shrink-0">
                                <p className="text-xs font-bold" style={{ color: 'var(--color-ink)' }}>
                                  <Secret>{fmtBRL(c.valorComissao)}</Secret>
                                </p>
                                <span className={`inline-block text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-md mt-0.5 ${
                                  c.status === 'pago' ? 'bg-green-soft text-green' : 'bg-amber-soft text-amber'
                                }`}>
                                  {c.status === 'pago' ? 'Pago' : 'Pendente'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}

                    {/* Rodapé — resumo do repasse (ação "Pagar" já fica no cabeçalho do card) */}
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border" style={{ background: 'var(--color-bg)' }}>
                      <div>
                        <p className="text-[10px]" style={{ color: 'var(--color-ink3)' }}>
                          {temPendente ? 'Pendente para repassar' : 'Tudo repassado'}
                        </p>
                        <p className="text-sm font-bold" style={{ color: temPendente ? 'var(--color-amber)' : 'var(--color-green)' }}>
                          <Secret>{fmtBRL(temPendente ? prof.pendente : prof.pago)}</Secret>
                        </p>
                      </div>
                      {temPendente ? (
                        <p className="text-[10px] text-right" style={{ color: 'var(--color-ink3)' }}>
                          Bruto do período<br/>
                          <strong className="text-[13px]" style={{ color: 'var(--color-ink)' }}><Secret>{fmtBRL(brutoDe(prof.itens))}</Secret></strong>
                        </p>
                      ) : (
                        <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold"
                          style={{ background: 'var(--color-green-soft)', color: 'var(--color-green)' }}>
                          <CircleCheck size={13} strokeWidth={2}/>Pago
                        </div>
                      )}
                    </div>
                  </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de confirmação de pagamento */}
      {pagando && (() => {
        const prof = profissionais.find(p => p.profissionalId === pagando);
        if (!prof) return null;
        return (
          <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40"
            onClick={() => !salvando && setPagando(null)}>
            <div className="bg-surface rounded-2xl p-6 w-full max-w-sm shadow-xl mx-4"
              onClick={e => e.stopPropagation()}
              style={{ animation: 'bm-pop .3s cubic-bezier(.2,.85,.3,1)' }}>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--color-ink3)' }}>Confirmar pagamento</p>
                  <h3 className="font-serif text-xl" style={{ color: 'var(--color-ink)' }}>{prof.nome}</h3>
                </div>
                <button onClick={() => setPagando(null)}
                  className="w-8 h-8 rounded-xl flex items-center justify-center transition hover:bg-bg"
                  style={{ color: 'var(--color-ink3)' }}>
                  <X size={16}/>
                </button>
              </div>
              <div className="rounded-xl p-4 text-center mb-6" style={{ background: 'var(--color-amber-soft)' }}>
                <p className="text-xs font-semibold mb-1" style={{ color: 'var(--color-amber)' }}>Total a repassar</p>
                <p className="text-3xl font-bold" style={{ color: 'var(--color-amber)', letterSpacing: '-0.02em' }}>
                  <Secret>{fmtBRL(prof.pendente)}</Secret>
                </p>
                <p className="text-[11px] mt-1" style={{ color: 'var(--color-amber)' }}>Pendentes de {periodoLabel}</p>
              </div>
              <button onClick={() => marcarPago(prof.profissionalId)}
                disabled={salvando}
                className="w-full h-12 rounded-xl text-white text-sm font-bold hover:opacity-90 transition disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ background: 'var(--color-green)' }}>
                {salvando ? 'Salvando...' : <><Banknote size={16}/>Confirmar pagamento</>}
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
