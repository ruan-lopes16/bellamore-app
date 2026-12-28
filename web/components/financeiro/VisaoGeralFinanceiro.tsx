'use client';
/**
 * Visão Geral do Financeiro (pedido do dono, 2026-12): em vez de um mês, o total de um intervalo,
 * por padrão do primeiro registro do estúdio até hoje, com as datas ajustáveis. Mostra o
 * demonstrativo somado e o mês a mês. Mesma conta do app (`visaoGeralFinanceira`, shared).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Secret } from '@/components/privacy';
import { Sk } from '@/components/Skeleton';
import { formatarMoeda } from '@shared/moeda';
import { atalhosVisaoGeral, hojeBRT, limitesDias } from '@shared/periodos';
import { DADOS_VAZIOS, visaoGeralFinanceira, type DadosFinanceiros } from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros, carregarInicioDosRegistros } from '@shared/kpis-financeiros-consultas';

const supabase = createClient();
const CAMPO = 'h-10 text-[13.5px] text-text-2 bg-surface border border-border rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-primary/20';
const ddmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function VisaoGeralFinanceiro({ empresaId }: { empresaId: string }) {
  const hoje = hojeBRT();
  const [inicio, setInicio] = useState('');      // primeiro registro (padrão do "Desde o início")
  const [ini, setIni] = useState('');
  const [fim, setFim] = useState(hoje);
  const [dados, setDados] = useState<DadosFinanceiros>(DADOS_VAZIOS);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const req = useRef(0);

  useEffect(() => {
    let ativo = true;
    carregarInicioDosRegistros(supabase, empresaId, hojeBRT())
      .then(d => { if (ativo) { setInicio(d); setIni(d); } })
      .catch(() => { if (ativo) { const d = `${hojeBRT().slice(0, 4)}-01-01`; setInicio(d); setIni(d); } });
    return () => { ativo = false; };
  }, [empresaId]);

  const atalhos = atalhosVisaoGeral(hoje, inicio || null);

  const limites = useMemo(() => (ini ? limitesDias(ini, fim) : null), [ini, fim]);

  useEffect(() => {
    if (!limites) return;
    const n = ++req.current;
    setLoading(true); setErro('');
    carregarDadosFinanceiros(supabase, empresaId, limites)
      .then(d => { if (n === req.current) setDados(d); })
      .catch(e => { if (n === req.current) { setDados(DADOS_VAZIOS); setErro((e as Error).message || 'erro desconhecido'); } })
      .finally(() => { if (n === req.current) setLoading(false); });
  }, [empresaId, limites]);

  const { kpis, meses } = useMemo(
    () => (limites ? visaoGeralFinanceira(dados, limites) : { kpis: null, meses: [] }),
    [dados, limites],
  );

  const linhas = kpis ? [
    { rotulo: 'Faturamento bruto',  valor: kpis.bruto,            tipo: 'linha' },
    { rotulo: 'Taxas de cartão',    valor: -kpis.taxasCartao,     tipo: 'linha' },
    { rotulo: 'Líquido após taxas', valor: kpis.liquidoAposTaxas, tipo: 'subtotal' },
    { rotulo: 'Comissões',          valor: -kpis.comissoes,       tipo: 'linha' },
    { rotulo: 'Despesas pagas',     valor: -kpis.despesas,        tipo: 'linha' },
    { rotulo: 'Lucro do período',   valor: kpis.lucro,            tipo: 'total' },
  ] as const : [];

  return (
    <div className="flex flex-col gap-4">
      {/* Filtros prontos (Desde o início, Este ano, Ano anterior…) e, abaixo, as datas livres. */}
      <div className="inline-flex h-10 p-1 rounded-lg border border-border bg-surface overflow-x-auto no-scrollbar max-w-full self-start" role="group" aria-label="Filtros prontos">
        {atalhos.map(a => {
          const on = a.ini === ini && a.fim === fim;
          return (
            <button key={a.key} type="button" aria-pressed={on} onClick={() => { setIni(a.ini); setFim(a.fim); }}
              className={`px-3 rounded-md text-[13px] font-medium whitespace-nowrap transition ${on ? 'text-on-solid' : 'text-text-3 hover:text-text'}`}
              style={on ? { background: 'var(--color-primary)' } : undefined}>
              {a.rotulo}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 flex-wrap -mt-1">
        <input type="date" value={ini} max={fim} aria-label="Data inicial"
          onChange={e => { const v = e.target.value; if (!v) return; setIni(v); if (v > fim) setFim(v); }} className={CAMPO}/>
        <span className="text-text-4 text-[12.5px]">até</span>
        <input type="date" value={fim} min={ini} max={hoje} aria-label="Data final"
          onChange={e => { const v = e.target.value; if (!v) return; setFim(v > hoje ? hoje : v); }} className={CAMPO}/>
      </div>
      {inicio && (
        <p className="text-[12.5px] text-text-3 -mt-2">Primeiro registro do estúdio em {ddmmaaaa(inicio)}.</p>
      )}

      {erro && (
        <div role="alert" className="px-4 py-3 rounded-xl border border-red/30 bg-red/5 text-sm text-red">
          Não foi possível carregar a visão geral: {erro}
        </div>
      )}

      {!erro && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-4 items-start">
          {/* Demonstrativo do período */}
          <section className="rounded-[10px] border border-border bg-surface overflow-hidden" aria-label="Demonstrativo do período">
            <p className="px-4 pt-4 pb-2 text-[15px] font-semibold text-text">Total do período</p>
            {loading || !kpis ? (
              <div className="px-4 pb-4 flex flex-col gap-3">{[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} className="h-4 w-full"/>)}</div>
            ) : (
              <div className="divide-y divide-[var(--color-border-soft)]">
                {linhas.map(l => (
                  <div key={l.rotulo} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className={`text-[13.5px] ${l.tipo === 'linha' ? 'text-text-2' : 'text-text font-semibold'}`}>{l.rotulo}</span>
                    <span className={`tabular-nums whitespace-nowrap ${l.tipo === 'total' ? 'text-[16px] font-bold' : 'text-[13.5px] font-semibold'}`}
                      style={{ color: l.tipo === 'total' && l.valor < 0 ? 'var(--color-rose)' : 'var(--color-ink)' }}>
                      <Secret>{formatarMoeda(l.valor)}</Secret>
                    </span>
                  </div>
                ))}
                <div className="px-4 py-2.5 text-[12.5px] text-text-3">
                  {kpis.atendimentos} atendimentos concluídos · ticket médio <Secret>{formatarMoeda(kpis.ticketMedio)}</Secret>
                </div>
              </div>
            )}
          </section>

          {/* Mês a mês, mais recente primeiro */}
          <section className="rounded-[10px] border border-border bg-surface overflow-hidden" aria-label="Mês a mês">
            <p className="px-4 pt-4 pb-2 text-[15px] font-semibold text-text">Mês a mês</p>
            <div className="grid grid-cols-[minmax(0,1fr)_repeat(2,minmax(0,1fr))] sm:grid-cols-[72px_repeat(4,minmax(0,1fr))] gap-3 px-4 h-9 items-center border-y border-border text-[12px] font-medium text-text-3">
              <span>Mês</span>
              <span className="text-right">Faturamento</span>
              <span className="hidden sm:block text-right">Comissões</span>
              <span className="hidden sm:block text-right">Despesas</span>
              <span className="text-right">Lucro</span>
            </div>
            {loading ? (
              <div className="p-4 flex flex-col gap-3">{[1, 2, 3, 4].map(i => <Sk key={i} className="h-4 w-full"/>)}</div>
            ) : meses.length === 0 ? (
              <p className="px-4 py-6 text-[13.5px] text-text-3 text-center">Nenhum registro no período.</p>
            ) : (
              <div className="divide-y divide-[var(--color-border-soft)] max-h-[520px] overflow-y-auto">
                {meses.map(m => (
                  <div key={m.chave} className="grid grid-cols-[minmax(0,1fr)_repeat(2,minmax(0,1fr))] sm:grid-cols-[72px_repeat(4,minmax(0,1fr))] gap-3 px-4 py-2.5 items-center text-[13px] tabular-nums">
                    <span className="font-semibold text-text capitalize">{m.rotuloAno}</span>
                    <span className="text-right text-text"><Secret>{formatarMoeda(m.bruto)}</Secret></span>
                    <span className="hidden sm:block text-right text-text-2"><Secret>{formatarMoeda(m.comissoes)}</Secret></span>
                    <span className="hidden sm:block text-right text-text-2"><Secret>{formatarMoeda(m.despesas)}</Secret></span>
                    <span className="text-right font-semibold" style={{ color: m.lucro < 0 ? 'var(--color-rose)' : 'var(--color-ink)' }}>
                      <Secret>{formatarMoeda(m.lucro)}</Secret>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
