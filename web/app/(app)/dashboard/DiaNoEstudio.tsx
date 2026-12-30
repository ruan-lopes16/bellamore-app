'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight, CalendarPlus, ChartGantt, Check, ChevronRight, CircleCheck, Clock3, Info, List, NotebookPen, TriangleAlert,
} from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Retrato } from '@/components/Retrato';
import { usePermissoes } from '@/components/PermissoesProvider';
import { LinhasDaObservacao, resumoDoHorario } from '@/components/observacoes/LeituraObservacao';
import { useEditorObservacao } from '@/components/observacoes/EditorObservacao';
import { useObservacoes } from '@/components/observacoes/useObservacoes';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, horaBRT } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { Detalhe, FilaHoje, emAberto } from './AgendaHoje';
import type { Atendimento, BloqueioDoDia } from './atendimentos';
import { emPistas } from './pistas';

type Props = {
  itens: Atendimento[];
  bloqueios: BloqueioDoDia[];
  hoje: string;
  horaInicial: string;
  previsto: number;
  /** Faturamento de hoje. Ausente para quem não vê os números do estúdio. */
  faturado?: number;
  /** Restrições da anamnese por cliente (só com permissão). */
  restricoes?: Record<string, string>;
  /** Visão da profissional: uma linha só, sem os nomes da equipe. */
  pessoal?: boolean;
};

/** Largura mínima de uma hora na linha, antes de medir a tela (a mesma de inicio.css). */
const HORA_PX = 68;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const paraMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

function daqui(minutos: number): string {
  if (minutos <= 0) return 'agora';
  if (minutos < 60) return `em ${minutos} min`;
  const resto = minutos % 60;
  return `em ${Math.floor(minutos / 60)}h${resto ? String(resto).padStart(2, '0') : ''}`;
}

/** Relógio de Brasília. À meia-noite pede os dados do novo dia, uma vez só. */
function useRelogio(hoje: string, horaInicial: string): string {
  const [hora, definirHora] = useState(horaInicial);
  const router = useRouter();
  useEffect(() => {
    let atualizando = false;
    const atualizar = () => {
      const agora = new Date();
      if (hojeBRT(agora) !== hoje) {
        if (!atualizando) router.refresh();
        atualizando = true;
        return;
      }
      definirHora(horaBRT(agora.toISOString()));
    };
    const timer = window.setInterval(atualizar, 15_000);
    window.addEventListener('focus', atualizar);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', atualizar);
    };
  }, [hoje, router]);
  return hora;
}

/** Esquerda e direita andam na pessoa; cima e baixo vão para o horário mais próximo de outra pessoa. */
function andarNaLinha(e: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const atual = (e.target as HTMLElement).closest<HTMLElement>('.dia-horario');
  if (!atual) return;
  const faixas = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.dia-pessoa'))
    .map(f => Array.from(f.querySelectorAll<HTMLElement>('.dia-horario'))).filter(f => f.length > 0);
  const linha = faixas.findIndex(f => f.includes(atual));
  const coluna = faixas[linha].indexOf(atual);
  let destino: HTMLElement | undefined;
  if (e.key === 'Home') destino = faixas[linha][0];
  else if (e.key === 'End') destino = faixas[linha].at(-1);
  else if (e.key === 'ArrowLeft') destino = faixas[linha][coluna - 1];
  else if (e.key === 'ArrowRight') destino = faixas[linha][coluna + 1];
  else {
    const de = Number(atual.dataset.de);
    destino = faixas[linha + (e.key === 'ArrowDown' ? 1 : -1)]
      ?.reduce((a, b) => Math.abs(Number(b.dataset.de) - de) < Math.abs(Number(a.dataset.de) - de) ? b : a);
  }
  e.preventDefault();
  if (!destino) return;
  destino.focus({ preventScroll: true });
  destino.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/** Situação que muda a aparência do horário na linha. */
function situacaoNaLinha(a: Atendimento, agora: number, proximo: string | undefined) {
  if (a.status === 'faltou') return { classe: 'faltou', texto: 'faltou' };
  if (!emAberto(a)) return { classe: 'feito', texto: 'concluído' };
  if (a.ate <= agora) return { classe: 'atraso', texto: 'falta fechar' };
  if (a.id === proximo) return { classe: 'vez', texto: 'próximo horário' };
  return { classe: '', texto: a.status === 'agendado' ? 'falta confirmar' : 'confirmado' };
}

function LinhaDoDia({ itens, bloqueios, agora, proximo, pessoal, abrir }: {
  itens: Atendimento[]; bloqueios: BloqueioDoDia[]; agora: number; proximo?: string; pessoal?: boolean;
  abrir: (id: string) => void;
}) {
  const rolagem = useRef<HTMLDivElement>(null);
  const regua = useRef<HTMLDivElement>(null);
  const [largura, medir] = useState(0);
  // Horas cheias, das 8h às 20h, alargando quando há atendimento antes ou depois.
  const inicio = Math.min(8, ...itens.map(a => Math.floor(a.de / 60)));
  const fim = Math.max(20, ...itens.map(a => Math.ceil(a.ate / 60)));
  const horas = fim - inicio;
  const pct = (m: number) => Math.min(100, Math.max(0, (m - inicio * 60) / (horas * 60) * 100));

  const pessoas = useMemo(() => {
    const mapa = new Map<string, { id: string; nome: string; foto: string | null; itens: Atendimento[] }>();
    for (const a of itens) {
      const p = mapa.get(a.profissionalId) ?? { id: a.profissionalId, nome: a.profissional, foto: a.foto, itens: [] };
      p.itens.push(a);
      mapa.set(a.profissionalId, p);
    }
    return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [itens]);

  // A escala muda com a tela (inicio.css): os nomes só dividem a pista quando cabem lado a lado.
  useLayoutEffect(() => {
    const el = regua.current;
    if (!el) return;
    medir(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => medir(el.clientWidth));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const pxPorMinuto = (largura || horas * HORA_PX) / (horas * 60);

  // Em tela estreita a linha rola: começa no horário de agora, não às 8h.
  const partida = useRef(pct(agora) / 100);
  useEffect(() => {
    const el = rolagem.current;
    if (el) el.scrollLeft = partida.current * el.scrollWidth - el.clientWidth * .4;
  }, []);

  return (
    <div ref={rolagem} className="dia-rolagem" onKeyDown={andarNaLinha}>
      <div className="dia-linha" data-pessoal={pessoal || undefined} style={{ '--horas': horas } as CSSProperties}>
        <div ref={regua} className="dia-horas" aria-hidden>
          {Array.from({ length: horas }, (_, i) => inicio + i)
            // A etiqueta da hora atual cobriria o rótulo ao lado.
            .filter(h => agora < h * 60 - 25 || agora > h * 60 + 42)
            .map(h => <span key={h} style={{ left: `${(h - inicio) / horas * 100}%` }}>{h}h</span>)}
        </div>
        {pessoas.map(p => {
          const pistas = emPistas(p.itens, a => primeiroNome(a.nome) ?? '', pxPorMinuto);
          return (
            <div key={p.id} className="dia-pessoa" role="group" aria-label={p.nome}
              style={{ '--pistas': Math.max(...pistas.map(x => x.pista)) + 1 } as CSSProperties}>
              {!pessoal && <span className="dia-nome" title={p.nome}><Retrato nome={p.nome} src={p.foto} tam={30} /><b>{primeiroNome(p.nome)}</b></span>}
              <div className="dia-trilho">
                {bloqueios.filter(b => !b.profissionalId || b.profissionalId === p.id).map(b => (
                  <i key={b.id} className="dia-bloqueio" title={b.titulo}
                    style={{ left: `${pct(b.de)}%`, width: `${pct(b.ate) - pct(b.de)}%` }}>{b.titulo}</i>
                ))}
                {pistas.map(({ item: a, pista }) => {
                  const s = situacaoNaLinha(a, agora, proximo);
                  return (
                    <button key={a.id} type="button" className={`dia-horario ${s.classe}`} aria-haspopup="dialog"
                      data-de={a.de} title={`${a.inicio} ${a.nome} · ${a.servico}`}
                      aria-label={`${a.inicio}, ${a.nome}, ${a.servico}, com ${a.profissional}, ${s.texto}`}
                      style={{ left: `${pct(a.de)}%`, width: `${pct(a.ate) - pct(a.de)}%`, '--pista': pista, '--cor': a.cor } as CSSProperties}
                      onClick={() => abrir(a.id)}>
                      <i><Retrato nome={a.nome} tam={28} />{s.classe === 'feito' && <Check size={15} strokeWidth={2.4} />}</i>
                      <span>{primeiroNome(a.nome)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {agora >= inicio * 60 && agora <= fim * 60 && (
          <div className="dia-agora" aria-hidden style={{ '--agora': pct(agora) / 100 } as CSSProperties}>
            <b>{String(Math.floor(agora / 60)).padStart(2, '0')}:{String(agora % 60).padStart(2, '0')}</b>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * O dia de hoje: a próxima cliente em destaque e todos os horários numa linha por profissional.
 * A mesma lista também pode ser vista em linhas, com valor e situação por extenso.
 */
export function DiaNoEstudio({ itens, bloqueios, hoje, horaInicial, previsto, faturado, restricoes = {}, pessoal }: Props) {
  const hora = useRelogio(hoje, horaInicial);
  const [id, selecionar] = useState<string | null>(null);
  const [soAbertos, filtrar] = useState(false);
  const [lista, verLista] = useState(false);
  const agora = paraMinutos(hora);

  // Ordem cronológica da consulta. Horas são HH:mm na mesma data de Brasília.
  const abertos = itens.filter(emAberto);
  const [seguinte, depois] = abertos.filter(a => a.inicio >= hora);
  const selecionado = itens.find(a => a.id === id);
  const concluidos = itens.filter(a => a.status === 'concluido').length;
  const podeFiltrar = abertos.length > 0 && abertos.length < itens.length;
  const restricao = seguinte?.clienteId ? restricoes[seguinte.clienteId] : undefined;

  // Observação da próxima cliente nos serviços de hoje. Sem a 115, fica só o recado do horário.
  const { pode } = usePermissoes();
  const { editar, editor } = useEditorObservacao();
  const obs = useObservacoes([seguinte?.clienteId]);
  const daVez = obs.disponivel && !obs.carregando && !obs.erro && seguinte ? obs.de(seguinte.clienteId, seguinte.servicoIds) : null;
  const linhas = daVez && seguinte ? resumoDoHorario(daVez, seguinte.observacao) : [];

  return (
    <section className="dia" aria-label={pessoal ? 'Seu dia' : 'O dia no estúdio'}>
      {seguinte ? (
        <div className="dia-proxima" key={seguinte.id}>
          <button type="button" className="dia-cliente press" aria-haspopup="dialog" onClick={() => selecionar(seguinte.id)}>
            <Retrato nome={seguinte.nome} tam={64} />
            <span className="min-w-0 wrap-anywhere">
              <small>Próxima às {seguinte.inicio} <b>{daqui(seguinte.de - agora)}</b></small>
              <strong>{seguinte.nome}</strong>
              <span>{seguinte.servico}{!pessoal && ` com ${primeiroNome(seguinte.profissional)}`}</span>
            </span>
          </button>
          {linhas.length > 0 ? (
            <button type="button" className="dia-aviso obs-inicio" aria-haspopup="dialog" title="Ver a observação completa" onClick={() => selecionar(seguinte.id)}>
              {restricao && <span className="obs-linha restricao"><TriangleAlert size={16} aria-label="Atenção" /><span>{restricao}</span></span>}
              <LinhasDaObservacao linhas={linhas} />
            </button>
          ) : daVez?.length && !restricao && pode('clientes.editar') ? (
            <button type="button" className="dia-aviso obs-inicio" aria-haspopup="dialog"
              onClick={() => editar({ cliente: { id: seguinte.clienteId!, nome: seguinte.nome }, item: daVez[0] })}>
              <span className="obs-linha"><NotebookPen size={16} aria-hidden /><span>Sem observação neste serviço. Anotar agora</span></span>
            </button>
          ) : restricao || seguinte.observacao ? (
            <p className="dia-aviso wrap-anywhere">
              {restricao ? <TriangleAlert size={17} aria-label="Atenção" /> : <Info size={17} />}
              <span>{restricao}{restricao && seguinte.observacao && '. '}{seguinte.observacao}</span>
            </p>
          ) : depois && (
            <p className="dia-aviso"><Clock3 size={17} /><span>Depois, às {depois.inicio}: {depois.nome}</span></p>
          )}
          {seguinte.comanda ? (
            <Link className="dia-acao press" href={`/comanda?atendimento=${encodeURIComponent(seguinte.id)}`}>
              {seguinte.comanda} comanda<ArrowRight size={18} />
            </Link>
          ) : (
            <button type="button" className="dia-acao press" onClick={() => selecionar(seguinte.id)}>
              Ver detalhes<ArrowRight size={18} />
            </button>
          )}
        </div>
      ) : (
        <div className="dia-proxima">
          <div className="dia-cliente">
            <CircleCheck size={42} strokeWidth={1.6} />
            <span>
              <strong>{itens.length > 0 ? 'Sem mais ninguém hoje' : 'Dia livre'}</strong>
              <span>{itens.length > 0 ? 'Nenhum horário em aberto daqui para a frente.' : 'Nenhum horário marcado para hoje.'}</span>
            </span>
          </div>
          <Link className="dia-acao press" href="/agenda?novo=1">Agendar<CalendarPlus size={18} /></Link>
        </div>
      )}

      <div className="dia-painel">
      <div className="dia-titulo">
        <h2>{pessoal ? 'Seu dia' : 'O dia no estúdio'}</h2>
        <p>
          {plural(itens.length, 'horário', 'horários')}, {plural(concluidos, 'concluído', 'concluídos')}
          {previsto > 0 && <>, <Secret>{formatarMoeda(previsto)}</Secret> na agenda</>}
          {faturado !== undefined && <>. Faturado hoje: <b><Secret>{formatarMoeda(faturado)}</Secret></b></>}
        </p>
        {itens.length > 0 && (
          <div className="dia-botoes">
            {podeFiltrar && !lista && (
              <button type="button" className="dia-botao press" aria-pressed={soAbertos} onClick={() => filtrar(!soAbertos)}>
                Só em aberto
              </button>
            )}
            <button type="button" className="dia-botao press" aria-pressed={lista} onClick={() => verLista(!lista)}>
              {lista ? <ChartGantt size={16} /> : <List size={16} />}{lista ? 'Ver na linha' : 'Ver em lista'}
            </button>
          </div>
        )}
        <Link href="/agenda" className="dia-abrir">Abrir agenda<ChevronRight size={14} strokeWidth={2} /></Link>
      </div>

      {itens.length > 0 && (lista
        ? <FilaHoje itens={itens} />
        : <LinhaDoDia itens={soAbertos && podeFiltrar ? abertos : itens} bloqueios={bloqueios} agora={agora}
            proximo={seguinte?.id} pessoal={pessoal} abrir={selecionar} />)}
      </div>
      {selecionado && <Detalhe item={selecionado} sair={() => selecionar(null)} aoAnotar={alvo => { selecionar(null); editar(alvo); }} />}
      {editor}
    </section>
  );
}
