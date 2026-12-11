'use client';

/**
 * @file RelatorioPacotes.tsx
 * Aba Relatório de Pacotes: utilização (sessões totais/usadas, aproveitamento) e receita pela regra
 * única de `calcularRelatorioUtilizacao` (shared/pacotes-consultas.ts) — receita só dos pacotes
 * pagos (o "a cobrar" ainda não entrou no faturamento), a mesma que o Financeiro soma pelas vendas.
 * Erro de carga mostra "—" e o aviso, nunca zeros.
 */
import { AlertCircle } from 'lucide-react';
import { Sk } from '@/components/Skeleton';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import type { RelatorioUtilizacao } from '@shared/pacotes-consultas';

const corPct = (_pct: number) => 'var(--color-primary)';

export function RelatorioPacotes({
  relatorio, loading, erro, sessoesRestantes, onTentarDeNovo,
}: {
  relatorio: RelatorioUtilizacao | null;
  loading: boolean;
  erro: string | null;
  /** Sessões que sobram nos pacotes ativos (da aba Vendidos); null = indisponível. */
  sessoesRestantes: number | null;
  onTentarDeNovo: () => void;
}) {
  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Sk className="h-24 rounded-[10px]"/>
        <Sk className="h-48 rounded-[10px]"/>
      </div>
    );
  }
  if (erro) {
    return (
      <div role="alert" className="flex items-center gap-3 rounded-[10px] px-4 py-3" style={{ background: 'var(--color-rose-soft)', border: '1px solid var(--color-border)' }}>
        <p className="flex-1 min-w-0 text-[13.5px] font-medium" style={{ color: 'var(--color-rose)' }}>{erro}</p>
        <button onClick={onTentarDeNovo} className="text-[13px] font-semibold hover:underline flex-shrink-0" style={{ color: 'var(--color-rose)' }}>Tentar de novo</button>
      </div>
    );
  }
  if (!relatorio || relatorio.vendas === 0) {
    return (
      <div className="rounded-[10px] border border-border bg-surface text-center py-14">
        <p className="text-text-3 text-[13.5px]">Nenhum pacote vendido para gerar relatório.</p>
      </div>
    );
  }

  const pagos = relatorio.vendas - relatorio.aCobrar;
  const kpis = [
    { label: 'Total de sessões',    value: String(relatorio.totalSessoes),  sub: 'combo e ilimitado não somam' },
    { label: 'Sessões realizadas',  value: String(relatorio.sessoesUsadas), sub: `${relatorio.aproveitamento}% de aproveitamento` },
    { label: 'Sessões restantes',   value: sessoesRestantes == null ? '—' : String(sessoesRestantes), sub: 'em pacotes ativos' },
    { label: 'Receita com pacotes', value: fmtBRL(relatorio.receitaTotal),  sub: `${pagos} paga${pagos !== 1 ? 's' : ''}${relatorio.aCobrar > 0 ? ` · ${relatorio.aCobrar} a cobrar` : ''}` },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Números numa faixa só, separados por divisórias (sem cartões soltos) */}
      <div className="rounded-[10px] border border-border bg-surface grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[var(--color-border-soft)]">
        {kpis.map(({ label, value, sub }) => (
          <div key={label} className="px-4 py-3.5 min-w-0">
            <p className="text-[12px] font-medium text-text-3">{label}</p>
            <p className="text-[20px] font-semibold text-text mt-0.5 whitespace-nowrap tabular-nums">{value}</p>
            <p className="text-[11.5px] text-text-4 truncate">{sub}</p>
          </div>
        ))}
      </div>
      {relatorio.foraDoFaturamento.quantidade > 0 && (
        <p className="text-xs text-text-3 -mt-3">
          {`${relatorio.foraDoFaturamento.quantidade} pacotes vendidos antes do registro de venda — ${fmtBRL(relatorio.foraDoFaturamento.valor)} fora do faturamento`}
        </p>
      )}

      <div className="rounded-[10px] border border-border bg-surface p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[14px] font-semibold text-text">Aproveitamento global</p>
          <span className="text-sm font-bold text-text">{relatorio.aproveitamento}%</span>
        </div>
        <div className="h-3 bg-bg rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.min(relatorio.aproveitamento, 100)}%`, background: corPct(relatorio.aproveitamento) }}/>
        </div>
        <div className="flex justify-between mt-2 text-xs text-text-4">
          <span>{relatorio.sessoesUsadas} realizadas</span>
          <span>{Math.max(0, relatorio.totalSessoes - relatorio.sessoesUsadas)} restantes</span>
        </div>
      </div>

      <div className="rounded-[10px] border border-border bg-surface overflow-hidden">
        <p className="text-[14px] font-semibold text-text px-4 py-3 border-b border-border">Utilização por pacote</p>
        <div className="divide-y divide-[var(--color-border-soft)]">
          {relatorio.porPacote.map(p => {
            const pct = p.totalSessoes > 0 ? Math.round((p.sessoesUsadas / p.totalSessoes) * 100) : 0;
            return (
              <div key={p.pacote_id || p.nome} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <p className="text-sm font-semibold text-text truncate">{p.nome}</p>
                  <span className="text-xs font-bold text-text-2 flex-shrink-0">{fmtBRL(p.receita)}</span>
                </div>
                {!p.combo && (
                  <div className="h-2 bg-bg rounded-full overflow-hidden mb-1.5">
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(pct, 100)}%`, background: corPct(pct) }}/>
                  </div>
                )}
                <div className="flex items-center justify-between text-[10px] text-text-4">
                  <span>{p.combo ? 'Combo · sem controle de sessões' : `${p.sessoesUsadas}/${p.totalSessoes} sessões · ${pct}% aproveitamento`}</span>
                  <span>{p.vendas} venda{p.vendas !== 1 ? 's' : ''}{p.aCobrar > 0 ? ` · ${p.aCobrar} a cobrar` : ''}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
