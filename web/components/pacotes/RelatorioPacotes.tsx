'use client';

/**
 * @file RelatorioPacotes.tsx
 * Aba Relatório de Pacotes: utilização (sessões totais/usadas, aproveitamento) e receita pela regra
 * única de `calcularRelatorioUtilizacao` (shared/pacotes-consultas.ts) — receita só dos pacotes
 * pagos (o "a cobrar" ainda não entrou no faturamento), a mesma que o Financeiro soma pelas vendas.
 * Erro de carga mostra "—" e o aviso, nunca zeros.
 */
import { AlertCircle, Gift } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Sk } from '@/components/Skeleton';
import { Vazio } from '@/components/Vazio';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import type { FiltroVendidos } from '@shared/pacotes';
import type { RelatorioUtilizacao } from '@shared/pacotes-consultas';

/** Fatia da barra de situação: quantos vendidos estão assim. Tocar abre a lista filtrada. */
export type SituacaoVendidos = { filtro: FiltroVendidos; label: string; tom: 'verde' | 'marca' | 'rosa'; n: number };

export function RelatorioPacotes({
  relatorio, loading, erro, sessoesRestantes, situacao, onVer, onTentarDeNovo,
}: {
  relatorio: RelatorioUtilizacao | null;
  loading: boolean;
  erro: string | null;
  /** Sessões que sobram nos pacotes ativos (da aba Vendidos); null = indisponível. */
  sessoesRestantes: number | null;
  /** null = os vendidos não carregaram. */
  situacao: SituacaoVendidos[] | null;
  onVer: (filtro: FiltroVendidos) => void;
  onTentarDeNovo: () => void;
}) {
  if (loading) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Carregando o relatório">
        <Sk className="h-24 rounded-[16px]"/>
        <Sk className="h-48 rounded-[16px]"/>
      </div>
    );
  }
  if (erro) {
    return (
      <div role="alert" className="cmd-aviso erro">
        <AlertCircle size={18}/><p>{erro}</p>
        <button type="button" className="cmd-botao" onClick={onTentarDeNovo}>Tentar de novo</button>
      </div>
    );
  }
  if (!relatorio || relatorio.vendas === 0) {
    return <section className="pc-painel"><Vazio icone={Gift} titulo="Nenhum pacote vendido para gerar relatório">O uso das sessões e a receita aparecem depois da primeira venda.</Vazio></section>;
  }

  const pagos = relatorio.vendas - relatorio.aCobrar;
  const numeros = [
    { label: 'Total de sessões',    value: String(relatorio.totalSessoes),  sub: 'combo e ilimitado não somam' },
    { label: 'Sessões realizadas',  value: String(relatorio.sessoesUsadas), sub: `${relatorio.aproveitamento}% de aproveitamento` },
    { label: 'Sessões restantes',   value: sessoesRestantes == null ? '—' : String(sessoesRestantes), sub: 'em pacotes ativos' },
    { label: 'Receita com pacotes', value: <Secret>{fmtBRL(relatorio.receitaTotal)}</Secret>, sub: `${pagos} ${pagos !== 1 ? 'pagas' : 'paga'}${relatorio.aCobrar > 0 ? `, ${relatorio.aCobrar} a cobrar` : ''}` },
  ];
  const comNumero = (situacao ?? []).filter(s => s.n > 0);

  return (
    <div className="pac-relatorio">
      <dl className="pc-painel pc-numeros" style={{ '--n': 4 } as React.CSSProperties}>
        {numeros.map(({ label, value, sub }) => (
          <div key={label}><dt>{label}</dt><dd><b>{value}</b><small>{sub}</small></dd></div>
        ))}
      </dl>
      {relatorio.foraDoFaturamento.quantidade > 0 && (
        <p className="pc-nota">
          <span>{`${relatorio.foraDoFaturamento.quantidade} pacotes vendidos antes do registro de venda — ${fmtBRL(relatorio.foraDoFaturamento.valor)} fora do faturamento`}</span>
        </p>
      )}

      <div className="pac-duplo">
        <section className="pc-painel">
          <div className="pc-topo"><h2>Aproveitamento global</h2><b>{relatorio.aproveitamento}%</b></div>
          <div className="pc-corpo">
            <span className="pac-barra grande" aria-hidden><i style={{ width: `${Math.min(relatorio.aproveitamento, 100)}%` }}/></span>
            <p className="pac-pontas">
              <span>{relatorio.sessoesUsadas} realizadas</span>
              <span>{Math.max(0, relatorio.totalSessoes - relatorio.sessoesUsadas)} restantes</span>
            </p>
          </div>
        </section>
        {comNumero.length > 0 && (
          <section className="pc-painel">
            <div className="pc-topo"><h2>Situação dos vendidos</h2></div>
            <div className="pc-corpo">
              <span className="pac-situacao" aria-hidden>{comNumero.map(s => <i key={s.filtro} className={s.tom} style={{ flexGrow: s.n }}/>)}</span>
              <div className="pac-legenda">
                {comNumero.map(s => (
                  <button key={s.filtro} type="button" onClick={() => onVer(s.filtro)}><i className={s.tom} aria-hidden/>{s.label}<b>{s.n}</b></button>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>

      <section className="pc-painel">
        <div className="pc-topo"><h2>Utilização por pacote</h2></div>
        <ul className="pac-ranking">
          {relatorio.porPacote.map(p => {
            const pct = p.totalSessoes > 0 ? Math.round((p.sessoesUsadas / p.totalSessoes) * 100) : 0;
            return (
              <li key={p.pacote_id || p.nome}>
                <p><b>{p.nome}</b><b><Secret>{fmtBRL(p.receita)}</Secret></b></p>
                {!p.combo && <span className="pac-barra" aria-hidden><i style={{ width: `${Math.min(pct, 100)}%` }}/></span>}
                <p className="pac-pontas">
                  <span>{p.combo ? 'Combo, sem controle de sessões' : `${p.sessoesUsadas} de ${p.totalSessoes} sessões, ${pct}% de aproveitamento`}</span>
                  <span>{p.vendas} {p.vendas !== 1 ? 'vendas' : 'venda'}{p.aCobrar > 0 ? `, ${p.aCobrar} a cobrar` : ''}</span>
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
