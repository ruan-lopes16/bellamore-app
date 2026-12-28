'use client';

/** Aba Calendário: o que entrou, o que saiu e o que vence em cada dia; tocar no dia mostra de onde veio. */
import Link from 'next/link';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, Info, Scissors, ShieldCheck, ShoppingCart, SlidersHorizontal, Wallet } from 'lucide-react';
import { Secret, usePrivacy } from '@/components/privacy';
import { Retrato } from '@/components/Retrato';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { valorCurto } from '@/lib/valorCurto';
import {
  calcularKpisFinanceiros, recortarDados, retiradasDoPeriodo, valorAtendimentoReceita, valorSaldoReceita,
  valorServicoExtra, valorTaxaReservaReceita, type DadosFinanceiros,
} from '@shared/kpis-financeiros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { DIAS_SEMANA_ABREV, gradeCalendarioMes, hojeBRT, horaBRT, limitesDias, rotuloDiaCurto, rotuloDiaExtenso, rotuloMesAno } from '@shared/periodos';
import type { RetiradaSocia, RetiradaSociaDevolucao } from '@/types';
import { LinhaDespesa, type AcoesDespesa } from './LinhaDespesa';
import type { Despesa } from './tipos';

export function CalendarioFinanceiro({ chave, dados, importado, despesas, retiradas, devolucoes, acoes, onRetirada }: {
  /** Mês exibido, 'yyyy-MM'. */
  chave: string;
  dados: DadosFinanceiros;
  /** Mês com fechamento importado: só o que foi registrado dia a dia aparece aqui. */
  importado: boolean;
  despesas: Despesa[];
  retiradas: RetiradaSocia[];
  devolucoes: RetiradaSociaDevolucao[];
  acoes: AcoesDespesa;
  onRetirada: (r: RetiradaSocia) => void;
}) {
  const hoje = hojeBRT();
  const { hidden } = usePrivacy();
  const [dia, setDia] = useState<string | null>(hoje.startsWith(chave) ? hoje : null);
  const painel = useRef<HTMLElement>(null);

  // Só as semanas que têm algum dia do mês.
  const grade = useMemo(() => {
    const dias = gradeCalendarioMes(chave, hoje);
    return dias.filter((_, i) => dias.slice(i - (i % 7), i - (i % 7) + 7).some(d => !d.foraDoMes));
  }, [chave, hoje]);

  const resumo = useMemo(() => new Map(grade.filter(d => !d.foraDoMes).map(d => {
    const l = limitesDias(d.dia, d.dia);
    const k = calcularKpisFinanceiros(dados, l);
    return [d.dia, {
      entrou: k.bruto,
      saiu: k.despesas + retiradasDoPeriodo(retiradas, devolucoes, l),
      vencem: despesas.filter(x => x.status === 'pendente' && x.data_vencimento === d.dia).length,
      kpis: k,
    }] as const;
  })), [grade, dados, despesas, retiradas, devolucoes]);

  function abrir(novo: string) {
    setDia(d => (d === novo ? null : novo));
    if (novo !== dia) requestAnimationFrame(() => painel.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }
  const doDia = dia ? resumo.get(dia) : undefined;

  return (
    <div className="fin-pilha">
      {importado && <p className="pc-nota marca"><Info size={17}/><span>{rotuloMesAno(chave)} é um fechamento importado. O calendário mostra só o que foi registrado dia a dia, então a soma pode ser menor que o total do mês.</span></p>}
      <section className="pc-painel" aria-label={`Calendário de ${rotuloMesAno(chave)}`}>
        <div className="fin-cal" onKeyDown={e => percorrerItens(e, true)}>
          {DIAS_SEMANA_ABREV.map(d => <span key={d} className="fin-cal-topo">{d}</span>)}
          {grade.map(({ dia: d, numero, foraDoMes, destacado }) => {
            const r = resumo.get(d);
            const partes = r && !hidden ? [r.entrou ? `entrou ${fmtBRL(r.entrou)}` : '', r.saiu ? `saiu ${fmtBRL(r.saiu)}` : '', r.vencem ? `${r.vencem} a vencer` : ''].filter(Boolean) : [];
            return (
              <button key={d} type="button" data-item={foraDoMes ? undefined : true} disabled={foraDoMes} aria-pressed={dia === d}
                className={`${foraDoMes ? 'fora' : ''}${destacado ? ' hoje' : ''}`} onClick={() => abrir(d)}
                aria-current={destacado ? 'date' : undefined} aria-label={`${rotuloDiaExtenso(d)}${partes.length ? `: ${partes.join(', ')}` : ''}`}>
                <b>{numero}</b>
                {!!r?.entrou && <span className="entrou"><Secret>{valorCurto(r.entrou)}</Secret></span>}
                {!!r?.saiu && <span className="saiu"><Secret>−{valorCurto(r.saiu)}</Secret></span>}
                {!!r?.vencem && <span className="vence">{r.vencem} <span>{r.vencem === 1 ? 'conta' : 'contas'}</span></span>}
              </button>
            );
          })}
        </div>
        <p className="fin-legenda"><span><i className="entrou"/>Entrou</span><span><i className="saiu"/>Saiu</span><span><i className="vence"/>A vencer</span></p>
      </section>
      {dia && doDia && (
        <section ref={painel} key={dia} className="pc-painel fin-dia" aria-label={rotuloDiaExtenso(dia)}>
          <div className="pc-topo">
            <h2>{rotuloDiaCurto(dia)}</h2>
            <Link href={`/agenda?dia=${dia}`} className="pc-link">Abrir agenda<ArrowRight size={16}/></Link>
          </div>
          <div className="pc-numeros" style={{ '--n': 3 } as React.CSSProperties}>
            <div><span>Entrou</span><b><Secret>{fmtBRL(doDia.entrou)}</Secret></b><small>{doDia.kpis.atendimentos} {doDia.kpis.atendimentos === 1 ? 'atendimento' : 'atendimentos'}</small></div>
            <div><span>Saiu</span><b><Secret>{fmtBRL(doDia.saiu)}</Secret></b><small>contas e retiradas</small></div>
            <div><span>Comissões</span><b><Secret>{fmtBRL(doDia.kpis.comissoes)}</Secret></b><small>geradas no dia</small></div>
          </div>
          <Movimentos dia={dia} dados={dados} despesas={despesas} retiradas={retiradas} acoes={acoes} onRetirada={onRetirada}/>
        </section>
      )}
    </div>
  );
}

function Movimentos({ dia, dados, despesas, retiradas, acoes, onRetirada }: {
  dia: string;
  dados: DadosFinanceiros;
  despesas: Despesa[];
  retiradas: RetiradaSocia[];
  acoes: AcoesDespesa;
  onRetirada: (r: RetiradaSocia) => void;
}) {
  const d = recortarDados(dados, limitesDias(dia, dia));
  const linhas: ReactNode[] = [];
  const simples = (chave: string, icone: ReactNode, titulo: string, apoio: string, valor: number) => linhas.push(
    <li key={chave} className="pc-linha">
      <span className="pc-icone neutro">{icone}</span>
      <span className="pc-meio"><b>{titulo}</b><small>{apoio}</small></span>
      <span className={`pc-valor ${valor < 0 ? 'saiu' : 'entrou'}`}><Secret>{valor < 0 ? `− ${fmtBRL(-valor)}` : fmtBRL(valor)}</Secret></span>
    </li>,
  );

  for (const a of d.agendamentos.filter(x => x.status === 'concluido').sort((x, y) => x.data_hora_inicio.localeCompare(y.data_hora_inicio))) {
    const nome = a.cliente?.nome ?? 'Sem cadastro';
    linhas.push(
      <li key={a.id}>
        <Link className="pc-linha" href={`/agenda?atendimento=${a.id}`} data-item>
          <Retrato nome={nome} tam={40}/>
          <span className="pc-meio"><b>{nome}</b><small>{a.servico?.nome ?? 'Atendimento'}, {horaBRT(a.data_hora_inicio)}{a.profissional?.nome ? `, com ${a.profissional.nome.split(' ')[0]}` : ''}</small></span>
          {a.pacote_cliente_id ? <span className="pc-selo">Pacote</span> : <span className="pc-valor entrou"><Secret>{fmtBRL(valorAtendimentoReceita(a))}</Secret></span>}
          <ChevronRight size={17} className="fin-seta" aria-hidden/>
        </Link>
      </li>,
    );
  }
  for (const x of d.servicosExtras) simples(x.id, <Scissors size={18}/>, x.servico?.nome ?? x.descricao ?? 'Serviço extra', `Serviço extra${x.cliente?.nome ? `, ${x.cliente.nome}` : ''}`, valorServicoExtra(x));
  for (const v of d.vendas) simples(v.id, <ShoppingCart size={18}/>, 'Venda', `Registrada às ${horaBRT(v.created_at)}`, Number(v.valor_final ?? 0));
  for (const t of d.taxasReserva) if (valorTaxaReservaReceita(t) > 0) simples(t.id, <ShieldCheck size={18}/>, 'Taxa de reserva', 'Paga fora da comanda', valorTaxaReservaReceita(t));
  for (const t of d.taxasCancelamento) simples(t.id, <ShieldCheck size={18}/>, 'Taxa de cancelamento', 'Recebida', Number(t.valor ?? 0));
  for (const m of d.saldoMovimentos) simples(m.id, <Wallet size={18}/>, 'Saldo de cliente', m.tipo === 'credito' ? 'Pago adiantado' : m.tipo === 'uso' ? 'Usado numa comanda' : 'Devolvido ou corrigido', valorSaldoReceita(m));
  for (const x of d.receitaAjustes ?? []) simples(x.id, <SlidersHorizontal size={18}/>, 'Ajuste de comanda', 'Comanda reaberta', Number(x.valor ?? 0));

  const contas = despesas.filter(x => (x.status === 'pago' ? x.data_pagamento : x.data_vencimento) === dia);
  const daDona = retiradas.filter(r => r.data === dia || r.convertido_em === dia);
  if (linhas.length + contas.length + daDona.length === 0) return <p className="fin-apoio fin-sem">Nada registrado neste dia.</p>;
  return (
    <ul className="pc-lista">
      {linhas}
      {contas.map(x => <LinhaDespesa key={x.id} despesa={x} acoes={acoes}/>)}
      {daDona.map(r => (
        <li key={r.id}>
          <button type="button" className="pc-linha" data-item onClick={() => onRetirada(r)}>
            <span className="pc-icone"><Wallet size={18}/></span>
            <span className="pc-meio"><b>{r.descricao || (r.tipo === 'emprestimo' ? 'Empréstimo' : 'Retirada')}</b><small>{r.tipo === 'emprestimo' ? 'Empréstimo da dona' : 'Retirada da dona'}</small></span>
            <span className="pc-valor"><Secret>− {fmtBRL(Number(r.valor))}</Secret></span>
            <ChevronRight size={17} className="fin-seta" aria-hidden/>
          </button>
        </li>
      ))}
    </ul>
  );
}
