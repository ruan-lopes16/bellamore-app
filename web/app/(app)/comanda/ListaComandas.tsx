'use client';

import { Fragment, useState, type MouseEvent, type ReactNode } from 'react';
import { Check, ChevronRight, CircleCheck, Lock, Receipt, Search } from 'lucide-react';
import { hojeBRT, horaBRT, rotuloDiaExtenso, diaDaSemana, DIAS_SEMANA_ABREV } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { BarraBusca } from '@/components/BarraBusca';
import { Retrato } from '@/components/Retrato';
import { SeletorPeriodo } from '@/components/SeletorPeriodo';
import { Sk } from '@/components/Skeleton';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Secret } from '@/components/privacy';
import { faltaFechar, servicosDoCartao, valorDoCartao, type ClienteComanda, type LinhaLista, type VisaoComanda } from './tipos';

export type AbaComandas = 'abertas' | 'fechadas';

const VISOES = [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']] as const;
const PERIODO = { dia: 'dia', semana: 'semana', mes: 'mês' } as const;
/** Linhas desenhadas por vez: o mês de um salão cheio passa de quinhentas. */
const LOTE = 60;

const dinheiro = (v: number) => <Secret>{formatarMoeda(v)}</Secret>;

function horarios(c: ClienteComanda): string {
  const horas = c.agendamentos.map(a => horaBRT(a.data_hora_inicio));
  return horas.length > 1 ? `${horas.slice(0, -1).join(', ')} e ${horas.at(-1)}` : horas[0] ?? '';
}

export type TotaisLista = {
  /** Já fechado no período (da profissional escolhida, quando há filtro). */
  fechado: number;
  /** Fechado mais o que ainda falta fechar. */
  previsto: number;
  /** Com filtro: primeiro nome da profissional e o total do salão. */
  profissional?: { nome: string; salao: number };
};

export function ListaComandas({
  visao, dia, rotulo, aoMudarVisao, aoPassar, aoEscolherDia,
  busca, aoBuscar, filtro, abertas, fechadas, aba, aoMudarAba,
  ativa, carregando, erro, aoRepetir, agora, ocupada, bloqueio, aoAbrir, totais,
}: {
  visao: VisaoComanda; dia: string; rotulo: string;
  aoMudarVisao: (v: VisaoComanda) => void;
  aoPassar: (passo: 1 | -1) => void;
  aoEscolherDia: (dia: string) => void;
  busca: string; aoBuscar: (v: string) => void;
  /** Seletor de profissional, para quem vê a equipe. */
  filtro?: ReactNode;
  abertas: LinhaLista[]; fechadas: LinhaLista[];
  aba: AbaComandas; aoMudarAba: (a: AbaComandas) => void;
  ativa?: string;
  carregando: boolean; erro?: string; aoRepetir: () => void;
  agora: number; ocupada: boolean;
  bloqueio: (c: ClienteComanda) => string | undefined;
  aoAbrir: (l: LinhaLista, evento: MouseEvent) => void;
  totais: TotaisLista;
}) {
  const termo = busca.trim();
  const mostrando = aba === 'abertas' ? abertas : fechadas;
  const outra = aba === 'abertas' ? fechadas : abertas;
  const chaveLote = `${visao}|${dia}|${aba}|${termo}`;
  const [lote, setLote] = useState({ chave: chaveLote, n: LOTE });
  const limite = lote.chave === chaveLote ? lote.n : LOTE;
  const linhas = mostrando.slice(0, limite);
  const parte = totais.profissional ? totais.profissional.salao : totais.previsto;
  const perc = parte > 0 ? Math.min(100, Math.round((totais.fechado / parte) * 100)) : 0;

  return (
    <section className="cmd-lista" aria-label="Lista de comandas">
      <div className="cmd-lista-topo">
        <SeletorPeriodo dia={dia} rotulo={rotulo} periodo={PERIODO[visao]} aoPassar={aoPassar} aoEscolher={aoEscolherDia} />
        <div className="ag-visao bm-comanda-view-toggle" role="group" aria-label="Visão das comandas">
          {VISOES.map(([v, nome]) => (
            <button key={v} type="button" aria-pressed={visao === v} onClick={() => aoMudarVisao(v)}>{nome}</button>
          ))}
        </div>
        <div data-busca-comanda title="Alt+Shift+B · Use as setas para escolher uma cliente e Enter para abrir">
          <BarraBusca valor={busca} onChange={aoBuscar} placeholder="Buscar cliente ou serviço" ariaLabel="Buscar cliente na comanda" />
          <span role="status" className="sr-only">
            {!carregando && `${mostrando.length} resultados. Use as setas para escolher uma cliente e Enter para abrir.`}
          </span>
        </div>
        {filtro}
        <SmoothTabs variant="underline" active={aba} onChange={k => aoMudarAba(k as AbaComandas)} aria-label="Situação das comandas"
          tabs={[
            { key: 'abertas', label: <>A fechar <span className="cmd-conta">{carregando ? '' : abertas.length}</span></> },
            { key: 'fechadas', label: <>Fechadas <span className="cmd-conta">{carregando ? '' : fechadas.length}</span></> },
          ]} />
      </div>

      <div className="cmd-linhas">
        {carregando ? (
          <div className="cmd-carregando">{[1, 2, 3, 4, 5].map(i => (
            <span key={i}><Sk className="w-[38px] h-[38px] rounded-full" /><span><Sk className="h-3.5 w-28" /><Sk className="h-3 w-36" /></span></span>
          ))}</div>
        ) : erro ? (
          <div className="cmd-vazio" role="alert">
            <p>{erro}</p>
            <button type="button" className="cmd-botao" onClick={aoRepetir}>Tentar de novo</button>
          </div>
        ) : linhas.length === 0 ? (
          <div className="cmd-vazio">
            {termo ? <Search size={26} /> : aba === 'abertas' && outra.length > 0 ? <CircleCheck size={26} /> : <Receipt size={26} />}
            <p>
              {termo ? `Nenhuma cliente encontrada para “${termo}”`
                : aba === 'fechadas' ? 'As comandas fechadas aparecem aqui.'
                : outra.length > 0 ? 'Tudo fechado neste período.'
                : visao !== 'dia' ? 'Nenhum atendimento neste período'
                : dia === hojeBRT() ? 'Nenhum atendimento hoje' : 'Nenhum atendimento neste dia'}
            </p>
            {termo && outra.length > 0 && (
              <button type="button" className="cmd-botao" onClick={() => aoMudarAba(aba === 'abertas' ? 'fechadas' : 'abertas')}>
                Ver {outra.length} {aba === 'abertas' ? (outra.length === 1 ? 'fechada' : 'fechadas') : 'a fechar'}
              </button>
            )}
          </div>
        ) : linhas.map((l, i) => {
          const c = l.cartao;
          const motivo = bloqueio(c);
          const valor = valorDoCartao(c);
          const atual = ativa === l.id;
          const novoDia = visao !== 'dia' && linhas[i - 1]?.dia !== l.dia;
          return (
            <Fragment key={l.id}>
              {novoDia && (
                <button type="button" className="cmd-dia" onClick={() => { aoMudarVisao('dia'); aoEscolherDia(l.dia); }} title="Ver só este dia">
                  {l.dia === hojeBRT() ? 'Hoje' : `${DIAS_SEMANA_ABREV[diaDaSemana(l.dia)]}, ${rotuloDiaExtenso(l.dia).replace(/ de \d{4}$/, '')}`}
                  <ChevronRight size={14} />
                </button>
              )}
              <button type="button" className="cmd-linha" data-cliente-comanda={l.id} aria-current={atual ? 'true' : undefined}
                disabled={!!motivo || ocupada} title={motivo} onClick={e => aoAbrir(l, e)}>
                <Retrato nome={c.nome} tam={38} />
                <span className="cmd-quem">
                  <b>{c.nome}</b>
                  <small>{c.agendamentos.length === 0 ? 'Só produtos/serviços extras' : `${horarios(c)}, ${servicosDoCartao(c)}`}</small>
                </span>
                <span className="cmd-valor">
                  {valor === 0 && c.agendamentos.every(a => a.pacote_cliente_id) ? <b>Pacote</b> : valor !== null && <b>{dinheiro(valor)}</b>}
                  {motivo ? <Lock size={14} aria-hidden /> : faltaFechar(c, agora) ? <i>Falta fechar</i>
                    : c.comandaId ? <Check size={15} strokeWidth={2.4} aria-label="Fechada" /> : null}
                </span>
              </button>
            </Fragment>
          );
        })}
        {!carregando && !erro && mostrando.length > limite && (
          <button type="button" className="cmd-mais" onClick={() => setLote({ chave: chaveLote, n: limite + LOTE })}>
            Mostrar mais {Math.min(LOTE, mostrando.length - limite)}
          </button>
        )}
      </div>

      {/* Total do período: segue a profissional do filtro, com o total do salão ao lado. */}
      {!carregando && !erro && (
        <div className="cmd-total">
          <p><span>Total {visao === 'dia' ? 'do dia' : visao === 'semana' ? 'da semana' : 'do mês'}{totais.profissional?.nome ? `, ${totais.profissional.nome}` : ''}</span><b>{dinheiro(totais.fechado)}</b></p>
          <div className="cmd-barra" aria-hidden><i style={{ width: `${perc}%` }} /></div>
          <small>
            {parte <= 0 ? 'Nada fechado ainda'
              : totais.profissional ? <><Secret>{perc}%</Secret> do total do salão, {dinheiro(parte)}</>
              : <><Secret>{perc}%</Secret> dos {dinheiro(parte)} marcados</>}
          </small>
        </div>
      )}
    </section>
  );
}
