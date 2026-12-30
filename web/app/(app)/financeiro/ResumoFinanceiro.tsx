'use client';

/** Aba Resumo: os quatro números do mês, a cascata, os vencimentos, os seis meses e as formas de pagamento. */
import { useState } from 'react';
import { ArrowRight, CircleCheck, Info } from 'lucide-react';
import { Cascata, type Destinos } from '@/components/financeiro/Cascata';
import type { LinhaCascata } from '@/components/financeiro/demonstrativo';
import { Secret, usePrivacy } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { valorCurto } from '@/lib/valorCurto';
import { variacaoPercentual, type KpisFinanceiros, type PontoEvolucao } from '@shared/kpis-financeiros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { rotuloMesAno, somarMeses } from '@shared/periodos';
import { LinhaDespesa, type AcoesDespesa } from './LinhaDespesa';
import { infoMetodo, type Despesa, type FormaDoMes } from './tipos';

const A_VISTA = 5;
const nomeMes = (chave: string) => rotuloMesAno(chave).split(' ')[0].toLowerCase();
const contas = (n: number) => `${n} conta${n === 1 ? '' : 's'}`;

export function ResumoFinanceiro({ chave, kpis, kpisAnt, linhas, destinos, evolucao, formas, pendentes, saldoEmAberto, notas, acoes, onMes, onDespesas }: {
  /** Mês exibido, 'yyyy-MM'. */
  chave: string;
  kpis: KpisFinanceiros;
  kpisAnt: KpisFinanceiros;
  linhas: LinhaCascata[];
  destinos: Destinos;
  evolucao: PontoEvolucao[];
  formas: FormaDoMes[];
  pendentes: Despesa[];
  /** Já recebido e ainda não atendido, hoje; null = sem esse dado no banco. */
  saldoEmAberto: number | null;
  notas: string[];
  acoes: AcoesDespesa;
  onMes: (chave: string) => void;
  onDespesas: () => void;
}) {
  const variacao = variacaoPercentual(kpis.bruto, kpisAnt.bruto);
  const margem = kpis.bruto > 0 ? Math.round((kpis.lucro / kpis.bruto) * 100) : null;
  const aPagar = pendentes.reduce((s, d) => s + Number(d.valor), 0);
  const importado = kpis.mesesComFechamento.length > 0;
  const vencimentos = [...pendentes].sort((a, b) => (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999'));

  return (
    <>
      {importado && (
        <p className="pc-nota marca mb-4"><Info size={17}/><span>{rotuloMesAno(chave)} é um fechamento importado: faturamento e comissões vêm do total guardado, não das comandas.</span></p>
      )}
      <div className="pc-numeros" style={{ '--n': 4 } as React.CSSProperties}>
        <div>
          <span>Faturamento</span>
          <b><Secret>{fmtBRL(kpis.bruto)}</Secret></b>
          <small>{kpis.atendimentos} {kpis.atendimentos === 1 ? 'atendimento' : 'atendimentos'}</small>
          {variacao !== null && <small><span className={variacao >= 0 ? 'fin-mais' : 'fin-menos'}><Secret>{variacao >= 0 ? '+' : '−'}{Math.abs(variacao)}%</Secret></span> em relação a {nomeMes(somarMeses(chave, -1))}</small>}
        </div>
        <div>
          <span>Líquido após taxas</span>
          <b><Secret>{fmtBRL(kpis.liquidoAposTaxas)}</Secret></b>
          <small><Secret>{fmtBRL(kpis.taxasCartao)}</Secret> de cartão</small>
        </div>
        <div className={kpis.lucro < 0 ? 'rosa' : 'verde'}>
          <span>Lucro</span>
          <b><Secret>{fmtBRL(kpis.lucro)}</Secret></b>
          {margem !== null && <small><Secret>{margem}%</Secret> do que entrou</small>}
        </div>
        <div>
          <span>A pagar</span>
          <b><Secret>{fmtBRL(aPagar)}</Secret></b>
          <small>{pendentes.length ? `${contas(pendentes.length)} em aberto` : 'Tudo em dia'}</small>
        </div>
      </div>

      <div className="fin-duas fin-resumo">
        <div className="fin-pilha">
          <section className="pc-painel" aria-label="De onde veio e para onde foi">
            <div className="pc-topo"><h2>De onde veio e para onde foi</h2></div>
            <div className="pc-corpo"><Cascata linhas={linhas} destinos={destinos}/></div>
            {notas.length > 0 && <div className="fin-notas">{notas.map(n => <p key={n}>{n}</p>)}</div>}
          </section>
          <section className="pc-painel" aria-label="Últimos seis meses">
            <div className="pc-topo"><h2>Últimos seis meses</h2><span className="fin-apoio">Toque para abrir o mês</span></div>
            <div className="pc-corpo"><SeisMeses pontos={evolucao} atual={chave} onMes={onMes}/></div>
          </section>
        </div>

        <div className="fin-pilha">
          <section className="pc-painel" aria-label="Próximos vencimentos">
            <div className="pc-topo">
              <h2>Próximos vencimentos</h2>
              <button type="button" className="pc-link" onClick={onDespesas}>Ver despesas<ArrowRight size={16}/></button>
            </div>
            {vencimentos.length === 0
              ? <Vazio icone={CircleCheck} titulo="Nada a pagar">Nenhuma despesa pendente neste mês.</Vazio>
              : <ul className="pc-lista">{vencimentos.slice(0, A_VISTA).map(d => <LinhaDespesa key={d.id} despesa={d} acoes={acoes}/>)}</ul>}
            {vencimentos.length > A_VISTA && <div className="pc-rodape">E mais {contas(vencimentos.length - A_VISTA)} em Despesas.</div>}
          </section>
          {!!saldoEmAberto && (
            <section className="pc-painel" aria-label="Saldo de clientes em aberto">
              <div className="pc-topo"><h2>Saldo de clientes em aberto</h2><b className="pc-valor"><Secret>{fmtBRL(saldoEmAberto)}</Secret></b></div>
              <p className="pc-corpo fin-apoio">Já recebido, falta atender. É o total de hoje e não muda com o mês.</p>
            </section>
          )}
          <section className="pc-painel" aria-label="Formas de pagamento">
            <div className="pc-topo"><h2>Formas de pagamento</h2></div>
            {formas.length === 0
              ? <p className="pc-corpo fin-apoio">Os pagamentos das comandas e vendas deste mês aparecem aqui.</p>
              : <div className="pc-corpo"><Formas formas={formas}/></div>}
          </section>
        </div>
      </div>
    </>
  );
}

/** Faturamento de cada mês com o lucro dentro da mesma barra; a linha de baixo lê o mês apontado. */
function SeisMeses({ pontos, atual, onMes }: { pontos: PontoEvolucao[]; atual: string; onMes: (chave: string) => void }) {
  const [apontado, setApontado] = useState<string | null>(null);
  const { hidden } = usePrivacy();
  const maior = Math.max(...pontos.map(p => p.bruto), 1);
  const lido = pontos.find(p => p.chave === (apontado ?? atual));
  return (
    <>
      <div className="fin-meses" onPointerLeave={() => setApontado(null)}>
        {pontos.map(p => {
          const parte = p.bruto > 0 ? Math.max(0, Math.min(100, (p.lucro / p.bruto) * 100)) : 0;
          return (
            <button key={p.chave} type="button" data-item aria-pressed={p.chave === atual}
              aria-label={`${rotuloMesAno(p.chave)}${hidden ? '' : `: faturamento ${fmtBRL(p.bruto)}, lucro ${fmtBRL(p.lucro)}`}`}
              onClick={() => onMes(p.chave)} onPointerEnter={() => setApontado(p.chave)}
              onFocus={() => setApontado(p.chave)} onBlur={() => setApontado(null)}>
              <b><Secret>{valorCurto(p.bruto)}</Secret></b>
              <span className="fin-meses-barra"><i style={{ height: `${(p.bruto / maior) * 100}%` }}><i style={{ height: `${parte}%` }}/></i></span>
              <span>{p.rotulo}</span>
            </button>
          );
        })}
      </div>
      <p className="fin-legenda"><span><i className="fat"/>Faturamento</span><span><i/>Lucro</span></p>
      {lido && (
        <dl className="fin-leitura">
          <div><dt>Mês</dt><dd>{rotuloMesAno(lido.chave)}</dd></div>
          <div><dt>Bruto</dt><dd><Secret>{fmtBRL(lido.bruto)}</Secret></dd></div>
          <div><dt>Comissões</dt><dd><Secret>{fmtBRL(lido.comissoes)}</Secret></dd></div>
          <div><dt>Despesas</dt><dd><Secret>{fmtBRL(lido.despesas)}</Secret></dd></div>
          <div><dt>Lucro</dt><dd className={lido.lucro < 0 ? 'fin-menos' : ''}><Secret>{fmtBRL(lido.lucro)}</Secret></dd></div>
        </dl>
      )}
    </>
  );
}

/** O que a cliente pagou em cada forma e, no cartão, quanto cai na conta. */
export function Formas({ formas }: { formas: FormaDoMes[] }) {
  return (
    <ul className="fin-formas">
      {formas.map(f => {
        const { label, icon: Icone } = infoMetodo(f.metodo);
        return (
          <li key={f.metodo}>
            <span className="fin-forma-nome"><Icone size={17}/>{label}<small>{f.quantidade} {f.quantidade === 1 ? 'transação' : 'transações'}</small></span>
            <span className="fin-forma-valor">
              {f.valor - f.liquido > 0.009 && <small>caem <Secret>{fmtBRL(f.liquido)}</Secret></small>}
              <b><Secret>{fmtBRL(f.valor)}</Secret></b><small>{f.percentual}%</small>
            </span>
            <span className="fin-barra" aria-hidden><i style={{ width: `${f.percentual}%` }}/></span>
          </li>
        );
      })}
    </ul>
  );
}
