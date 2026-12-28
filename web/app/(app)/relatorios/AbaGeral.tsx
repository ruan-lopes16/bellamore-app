'use client';

/** Relatórios, Visão geral: os números do período, o faturamento no tempo, quando enche e a conta até o lucro. */
import { useState, type ReactNode } from 'react';
import { ArrowRight, ReceiptText } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { Sk } from '@/components/Skeleton';
import { Formas } from '@/app/(app)/financeiro/ResumoFinanceiro';
import type { FormaDoMes } from '@/app/(app)/financeiro/tipos';
import { mediaDaSerie, type PontoSerie } from '@shared/kpis-financeiros';
import type { CartaoKpiRelatorio, ItemRankingSimples, LinhaResumoFinanceiro, MapaHorarios as Mapa } from '@shared/relatorios';
import { DIAS_SEMANA_ABREV, diaDaSemana, rotuloDataBR, rotuloMesAno, somarDias } from '@shared/periodos';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { ErroDaAba, Delta, Numeros, Ranking, type ItemRank } from './pecas';
import { GraficoFaturamento, type Barra } from './GraficoFaturamento';
import { MapaHorarios } from './MapaHorarios';
import { GraficoRelatorioSkeleton, PainelRelatorioSkeleton } from './RelatoriosSkeleton';

export type SerieDoPeriodo = { passo: 'dia' | 'semana' | 'mes'; pontos: PontoSerie[] };

const ROTULO_PASSO = { dia: 'Por dia', semana: 'Por semana', mes: 'Por mês' } as const;
const POR_PASSO = { dia: 'por dia com movimento', semana: 'por semana', mes: 'por mês' } as const;

/** 'Sex, 12/12', 'Semana de 06/12 a 12/12' ou 'Dezembro 2026'. */
function nomeDaBarra(passo: SerieDoPeriodo['passo'], chave: string, fimPeriodo: string): string {
  if (passo === 'mes') return rotuloMesAno(chave);
  const curta = (d: string) => rotuloDataBR(d).slice(0, 5);
  if (passo === 'dia') return `${DIAS_SEMANA_ABREV[diaDaSemana(chave)]}, ${curta(chave)}`;
  const sabado = somarDias(chave, 6 - diaDaSemana(chave));
  return `Semana de ${curta(chave)} a ${curta(sabado < fimPeriodo ? sabado : fimPeriodo)}`;
}

export function AbaGeral({
  carregando, numeros, outros, series, hoje, fimPeriodo, avisoExtras, notaFechamento, notaBruto, resumo, servicos, formas,
  despesas, horarios, agendadas, onDia, onServicos,
}: {
  carregando: boolean;
  numeros: CartaoKpiRelatorio[];
  outros: CartaoKpiRelatorio[];
  /** Da mais detalhada para a mais resumida. */
  series: SerieDoPeriodo[];
  hoje: string;
  /** Último dia do período ('yyyy-MM-dd'). */
  fimPeriodo: string;
  avisoExtras: string | null;
  notaFechamento: ReactNode;
  /** Explica o bruto quando há mês importado. */
  notaBruto: string | null;
  resumo: LinhaResumoFinanceiro[];
  servicos: ItemRank[];
  formas: FormaDoMes[];
  despesas: ItemRankingSimples[];
  horarios: { dados?: Mapa; erro?: string; repetir: () => void };
  /** Pessoas diferentes com horário no período (sem cancelados); período futuro = já agendado. */
  agendadas: { clientes: number; horarios: number; delta: number | null; rotuloDelta: string } | null;
  onDia: (dia: string) => void;
  onServicos: () => void;
}) {
  const [passo, setPasso] = useState<SerieDoPeriodo['passo'] | null>(null);

  if (carregando) return (
    <div className="rel-pilha">
      <Numeros itens={numeros.map(c => ({ rotulo: c.rotulo, valor: '' }))} carregando/>
      <GraficoRelatorioSkeleton/>
      <div className="es-duas"><PainelRelatorioSkeleton/><PainelRelatorioSkeleton/></div>
    </div>
  );

  const serie = series.find(s => s.passo === passo) ?? series[0];
  const media = mediaDaSerie(serie.pontos);
  const barras: Barra[] = serie.pontos.map(p => ({ ...p, valor: Math.max(0, p.valor), nome: nomeDaBarra(serie.passo, p.chave, fimPeriodo) }));
  // Barra do período em curso hachurada (ainda não fechou; não é queda).
  const emCurso = fimPeriodo >= hoje ? barras.reduce((ult, b, i) => (b.chave <= hoje ? i : ult), -1) : -1;

  return (
    <div className="rel-pilha">
      {/* Os 4 números principais, com a comparação embutida */}
      <Numeros itens={numeros.map(c => ({
        rotulo: c.rotulo, valor: c.valor, delta: c.delta, apoio: c.delta !== null ? c.rotuloDelta : c.sub,
        tom: c.negativo && c.id === 'lucro' ? 'rosa' : undefined,
      }))}/>
      {avisoExtras && <p className="fin-apoio">{avisoExtras}</p>}

      <section className="pc-painel" aria-label="Faturamento no período">
        <div className="pc-topo rel-topo">
          <h2>Faturamento</h2>
          {media > 0 && barras.length > 1 && <span className="fin-apoio rel-media-texto">Média de <Secret>{fmtBRL(media)}</Secret> {POR_PASSO[serie.passo]}</span>}
          {series.length > 1 && (
            <div className="ag-visao rel-passo" role="group" aria-label="Agrupar o gráfico">
              {series.map(s => <button key={s.passo} type="button" aria-pressed={s.passo === serie.passo} onClick={() => setPasso(s.passo)}>{ROTULO_PASSO[s.passo]}</button>)}
            </div>
          )}
        </div>
        <div className="pc-corpo">
          {barras.every(b => b.valor === 0)
            ? <p className="rel-nada">Sem faturamento no período</p>
            : <GraficoFaturamento key={`${serie.passo}-${barras[0].chave}-${barras.length}`} barras={barras} media={media} emCurso={emCurso}
                onAbrir={serie.passo === 'dia' ? onDia : undefined}/>}
          {notaFechamento}
        </div>
      </section>

      <div className="es-duas">
        <section className="pc-painel" aria-label="Quando o estúdio enche">
          <div className="pc-topo"><h2>Quando o estúdio enche</h2></div>
          <div className="pc-corpo">
            {horarios.erro ? <ErroDaAba oQue="os horários" erro={horarios.erro} repetir={horarios.repetir}/>
              : !horarios.dados ? <Sk className="h-[214px] w-full rounded-xl"/>
              : horarios.dados.maior === 0 ? <p className="rel-nada">Nenhum horário marcado no período</p>
              : <MapaHorarios mapa={horarios.dados}/>}
          </div>
        </section>
        <section className="pc-painel" aria-label="Formas de pagamento">
          <div className="pc-topo"><h2>Formas de pagamento</h2></div>
          <div className="pc-corpo">
            {formas.length === 0 ? <p className="rel-nada">Nenhum pagamento registrado no período</p> : <Formas formas={formas}/>}
          </div>
        </section>
      </div>

      <div className="es-duas">
        <section className="pc-painel" aria-label="Resumo financeiro">
          <div className="pc-topo"><h2>Resumo financeiro</h2></div>
          <dl className="rel-conta">
            {resumo.map(l => (
              <div key={l.id} data-tipo={l.tipo}>
                <dt>{l.rotulo}</dt>
                <dd className={l.tipo === 'resultado' ? (l.valor >= 0 ? 'fin-mais' : 'fin-menos') : undefined}>
                  <Secret>{l.tipo === 'saida' && l.valor > 0 ? '− ' : ''}{fmtBRL(l.valor)}</Secret>
                </dd>
                {l.id === 'bruto' && notaBruto && <small>{notaBruto}</small>}
              </div>
            ))}
          </dl>
        </section>
        <section className="pc-painel" aria-label="Serviços que mais faturam">
          <div className="pc-topo">
            <h2>Serviços que mais faturam</h2>
            {servicos.length > 0 && <button type="button" className="pc-link" onClick={onServicos}>Ver todos<ArrowRight size={16}/></button>}
          </div>
          <div className="pc-corpo">
            {servicos.length === 0 ? <p className="rel-nada">Sem atendimentos concluídos no período</p> : <Ranking itens={servicos.slice(0, 6)}/>}
          </div>
        </section>
      </div>

      <div className="es-duas">
        <section className="pc-painel" aria-label="Despesas por categoria">
          <div className="pc-topo"><h2>Despesas por categoria</h2><span className="fin-apoio">só as pagas</span></div>
          {despesas.length === 0
            ? <Vazio icone={ReceiptText} titulo="Nenhuma despesa paga no período">As pendentes ficam no Financeiro.</Vazio>
            : <div className="pc-corpo"><Ranking className="neutro" itens={despesas.map(d => ({ chave: d.nome, nome: d.nome, valor: fmtBRL(d.valor), parte: d.pct }))}/></div>}
        </section>
        <section className="pc-painel" aria-label="Outros indicadores">
          <div className="pc-topo"><h2>Outros indicadores</h2></div>
          <dl className="rel-conta">
            {outros.map(c => (
              <div key={c.id}>
                <dt>{c.rotulo}</dt>
                <dd className={c.negativo && c.id === 'aposRetiradas' ? 'fin-menos' : undefined}><Secret>{c.valor}</Secret></dd>
                {(c.sub || c.delta !== null) && <small><Secret>{c.delta !== null ? <><Delta valor={c.delta}/> {c.rotuloDelta}</> : c.sub}</Secret></small>}
              </div>
            ))}
            <div>
              <dt>Clientes agendadas</dt>
              <dd>{agendadas ? agendadas.clientes : '—'}</dd>
              {agendadas && <small>{agendadas.horarios} {agendadas.horarios === 1 ? 'horário' : 'horários'}{agendadas.delta !== null && <>, <Delta valor={agendadas.delta}/> {agendadas.rotuloDelta}</>}</small>}
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
