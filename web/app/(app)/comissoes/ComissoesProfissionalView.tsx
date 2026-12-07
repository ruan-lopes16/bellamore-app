'use client';

/**
 * @file comissoes/ComissoesProfissionalView.tsx
 * Minhas comissões (profissional). Mesma fonte, períodos e regras da gestão
 * e do app: carregarComissoesDoPeriodo (created_at em Brasília) filtrado
 * pela própria profissional, PERIODOS_COMISSAO e @shared/comissoes.
 */
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Banknote } from 'lucide-react';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { Secret } from '@/components/privacy';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import {
  PERIODOS_COMISSAO, limitesPeriodoComissao, rotuloPeriodoComissao, hojeBRT, rotuloDataHoraBRT,
  type PeriodoComissao,
} from '@shared/periodos';
import {
  normalizarComissoes, filtrarComissoes, FILTROS_COMISSAO, type ComissaoItem, type FiltroComissao,
} from '@shared/comissoes';
import { resumoComissoesProfissional } from '@shared/kpis-financeiros';
import { carregarComissoesDoPeriodo } from '@shared/comissoes-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

const supabase = createClient();

export default function ComissoesProfissionalView() {
  const empresaAtiva = useEmpresaAtiva();
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [userId,    setUserId]    = useState<string | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  const [itens, setItens] = useState<ComissaoItem[]>([]);
  const [erroCarga, setErroCarga] = useState('');
  const [categoriasCustom, setCategoriasCustom] = useState<CategoriaCustom[]>([]);
  const reqRef = useRef(0);

  const hoje = hojeBRT();
  const limites = useMemo(() => limitesPeriodoComissao(periodo, hoje, deslocamento), [periodo, hoje, deslocamento]);
  const periodoLabel = rotuloPeriodoComissao(periodo, limites);
  // Nunca navega para o futuro: com deslocamento 0 a seta "próximo" fica desabilitada.
  const podeAvancar = deslocamento < 0;

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const data = { empresa_id: empresaAtiva.empresaId };
      if (data) setEmpresaId(data.empresa_id);
    })();
  }, []);

  const fetchData = useCallback(async () => {
    if (!empresaId || !userId) return;
    const req = ++reqRef.current;
    setLoading(true);
    setErroCarga('');
    try {
      const [rows, rCat] = await Promise.all([
        carregarComissoesDoPeriodo(supabase, empresaId, limites, { profissionalId: userId }),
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
  }, [empresaId, userId, limites]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const resumo = useMemo(() => resumoComissoesProfissional(
    itens.map(c => ({ agendamento_id: c.agendamentoId, valor_servico: c.valorServico, valor_comissao: c.valorComissao, status: c.status })),
  ), [itens]);

  const lista = useMemo(() => filtrarComissoes(itens, filtro), [itens, filtro]);

  // Bruto produzido e Total comissão ficam no card de destaque (padrão do dono, 2026-12).
  const cards = [
    { label: 'Recebido',       val: fmtBRL(resumo.comissaoPaga),     cor: 'var(--color-green)'   },
    { label: 'A receber',      val: fmtBRL(resumo.comissaoPendente), cor: 'var(--color-amber)'   },
    { label: 'Atendimentos',   val: String(resumo.atendimentos),     cor: 'var(--color-ink)'     },
    { label: 'Comissão média', val: fmtBRL(resumo.comissaoMedia),    cor: 'var(--color-ink)'     },
  ];

  return (
    <div className="bm-page">
      <CabecalhoTela rotulo="Minha conta" titulo="Minhas comissões" className="!mb-3" />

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

      {/* Navegação de período */}
      <div className="flex items-center gap-2 mb-5">
        <SeletorMes rotulo={periodoLabel}
          onAnterior={() => setDeslocamento(x => x - 1)}
          onSeguinte={podeAvancar ? () => setDeslocamento(x => x + 1) : null}/>
      </div>

      {erroCarga && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-xl border border-red/30 bg-red/5 text-sm text-red">
          Não foi possível carregar suas comissões: {erroCarga}
        </div>
      )}

      {/* Destaque: bruto produzido e comissão do período */}
      <div className="grid grid-cols-2 gap-3 mb-3 rounded-2xl p-4"
        style={{ background: 'linear-gradient(135deg, #2C1750 0%, #4A2A86 100%)', boxShadow: '0 8px 24px rgba(44,23,80,0.16)' }}>
        {[
          { label: 'Bruto produzido', val: fmtBRL(resumo.faturamentoBruto) },
          { label: 'Total comissão',  val: fmtBRL(resumo.comissaoTotal) },
        ].map(s => (
          <div key={s.label} className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest mb-1.5 truncate" style={{ color: 'rgba(255,255,255,0.6)' }}>{s.label}</p>
            <p className="text-xl sm:text-2xl font-extrabold whitespace-nowrap tabular-nums" style={{ color: '#fff', letterSpacing: '-0.03em' }}>
              {loading || erroCarga ? '—' : <Secret>{s.val}</Secret>}
            </p>
          </div>
        ))}
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {cards.map(s => (
          <div key={s.label} className="bg-surface border border-border rounded-2xl p-4 min-w-0"
            style={{ boxShadow: '0 1px 4px rgba(44,23,80,0.04)' }}>
            <p className="text-[10px] font-bold uppercase tracking-widest mb-2 truncate" style={{ color: 'var(--color-ink4)' }}>{s.label}</p>
            <p className="text-base sm:text-lg font-bold whitespace-nowrap tabular-nums" style={{ color: s.cor, letterSpacing: '-0.02em' }}>
              {loading || erroCarga ? '—' : <Secret>{s.val}</Secret>}
            </p>
          </div>
        ))}
      </div>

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
        <div className="flex flex-col gap-2">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-surface border border-border rounded-2xl p-4 flex items-center gap-3">
              <Sk className="w-8 h-8 rounded-lg flex-shrink-0"/>
              <div className="flex-1"><Sk className="h-3.5 w-32 mb-1.5"/><Sk className="h-3 w-20"/></div>
              <Sk className="h-5 w-16"/>
            </div>
          ))}
        </div>
      ) : erroCarga ? null : lista.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Banknote size={28} className="mb-3" style={{ color: 'var(--color-ink4)' }}/>
          <h2 className="font-serif text-xl mb-1" style={{ color: 'var(--color-ink)' }}>Sem comissões</h2>
          <p className="text-sm" style={{ color: 'var(--color-ink3)' }}>Nenhuma comissão neste período.</p>
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden" style={{ boxShadow: '0 1px 4px rgba(44,23,80,0.04)' }}>
          {lista.map((c, i) => {
            const r   = resolverCategoriaServico(c.servicoCategoria, c.servicoCategoriaId, categoriasCustom);
            const cor = r.cor;
            const bg  = r.bg;
            return (
              <div key={c.id}
                className={`flex items-center gap-3 px-4 py-3 ${i < lista.length - 1 ? 'border-b border-border' : ''}`}>
                <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: bg }}>
                  {r.iconeCustom
                    ? <CategoriaIconCustom name={r.iconeCustom} size={16} color={cor}/>
                    : <CategoriaIcon categoria={r.iconeBuiltin ?? 'outros'} size={16} color={cor}/>}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate" style={{ color: 'var(--color-ink)' }}>
                    {c.servicoNome}
                  </p>
                  <p className="text-xs truncate" style={{ color: 'var(--color-ink3)' }}>
                    {c.clienteNome}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--color-ink3)' }}>
                    Bruto <Secret>{fmtBRL(c.valorServico)}</Secret> × {c.percentual}%
                    <span className="ml-1.5 opacity-70">{rotuloDataHoraBRT(c.dataAtendimento ?? c.criadaEm)}</span>
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-bold" style={{ color: 'var(--color-ink)' }}><Secret>{fmtBRL(c.valorComissao)}</Secret></p>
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
      )}
    </div>
  );
}
