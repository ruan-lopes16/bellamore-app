'use client';

import { useEffect, useEffectEvent, useRef, useState, useLayoutEffect, type KeyboardEvent } from 'react';
import { addDays, addMonths, isSameDay } from 'date-fns';
import { horariosDoDia, type Janela } from '@shared/agenda';
import { atalhosLigados } from '@/lib/aparelho';
import { camadaAberta } from '@/lib/atalhosTeclado';
import { TL_HOUR_H, horaDoClique } from './visoes';

const semAtalhos = (e: KeyboardEvent) =>
  e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing;

/** Domingo inicia a semana. Mudar de mês preserva o dia ou limita ao último válido. */
export function dataPelaTecla(dia: Date, tecla: string): Date | null {
  switch (tecla) {
    case 'ArrowLeft': return addDays(dia, -1);
    case 'ArrowRight': return addDays(dia, 1);
    case 'ArrowUp': return addDays(dia, -7);
    case 'ArrowDown': return addDays(dia, 7);
    case 'Home': return addDays(dia, -dia.getDay());
    case 'End': return addDays(dia, 6 - dia.getDay());
    case 'PageUp': return addMonths(dia, -1);
    case 'PageDown': return addMonths(dia, 1);
    default: return null;
  }
}

/** Um ponto de Tab por calendário. Ao mudar de semana, o botão anterior sai do DOM. */
export function useDatasAgenda(dia: Date, selecionar: (d: Date) => void) {
  const ativo = useRef<HTMLButtonElement>(null);
  const mover = useRef(false);
  useLayoutEffect(() => {
    if (!mover.current) return;
    mover.current = false;
    ativo.current?.focus();
  }, [dia]);
  return (d: Date) => {
    const atual = isSameDay(d, dia);
    return {
      ref: atual ? ativo : undefined,
      tabIndex: atual ? 0 : -1,
      'aria-keyshortcuts': 'ArrowLeft ArrowRight ArrowUp ArrowDown Home End PageUp PageDown',
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
        if (semAtalhos(e)) return;
        const destino = dataPelaTecla(d, e.key);
        if (!destino) return;
        e.preventDefault();
        if (isSameDay(destino, dia)) return ativo.current?.focus();
        mover.current = true;
        selecionar(destino);
      },
    };
  };
}

/** Na Semana, percorre as ações reais de cada dia, inclusive quando há horários bloqueados. */
export function navegarSemana(e: KeyboardEvent<HTMLDivElement>) {
  if (semAtalhos(e) || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  const alvo = e.target;
  if (!(alvo instanceof HTMLButtonElement)) return;
  const origem = alvo.closest<HTMLElement>('[data-dia-semana]')?.dataset.diaSemana;
  if (origem === undefined) return;
  const acoes = (dia: number) => Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(
    `button[data-dia-semana="${dia}"], [data-dia-semana="${dia}"] button:not(:disabled)`,
  ));
  const dia = Number(origem);
  const lista = acoes(dia);
  const indice = lista.indexOf(alvo);
  if (indice < 0) return;
  e.preventDefault();
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const vizinha = acoes(dia + (e.key === 'ArrowRight' ? 1 : -1));
    vizinha[Math.min(indice, vizinha.length - 1)]?.focus();
    return;
  }
  const fim = lista.length - 1;
  const pos = e.key === 'Home' ? 0 : e.key === 'End' ? fim : indice + (e.key === 'ArrowUp' ? -1 : 1);
  lista[pos]?.focus();
}

/**
 * No Dia, setas entre os cartões (atendimentos e bloqueios): para cima e para baixo na mesma
 * profissional, para os lados vai ao cartão mais próximo em horário da coluna vizinha que tiver algum.
 */
export function navegarCartoes(e: KeyboardEvent<HTMLElement>) {
  if (semAtalhos(e) || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  const alvo = (e.target as HTMLElement).closest<HTMLElement>('[data-cartao]');
  const coluna = alvo?.closest<HTMLElement>('[data-coluna-prof]');
  if (!alvo || !coluna) return;
  const topo = (el: HTMLElement) => el.offsetTop;
  const cartoes = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('[data-cartao]')).sort((a, b) => topo(a) - topo(b));
  const daqui = cartoes(coluna);
  let destino: HTMLElement | undefined;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const colunas = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-coluna-prof]'));
    const passo = e.key === 'ArrowRight' ? 1 : -1;
    for (let i = colunas.indexOf(coluna) + passo; i >= 0 && i < colunas.length && !destino; i += passo) {
      destino = cartoes(colunas[i]).sort((a, b) => Math.abs(topo(a) - topo(alvo)) - Math.abs(topo(b) - topo(alvo)))[0];
    }
  } else {
    const pos = daqui.indexOf(alvo);
    destino = daqui[e.key === 'Home' ? 0 : e.key === 'End' ? daqui.length - 1 : pos + (e.key === 'ArrowUp' ? -1 : 1)];
  }
  e.preventDefault();
  const foco = destino?.matches('button') ? destino : destino?.querySelector<HTMLElement>('button');
  foco?.focus({ preventScroll: true });
  foco?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

const CAMPOS = 'input, textarea, select, [contenteditable=true]';

export type AtalhosAgenda = {
  visao: (v: 'timeline' | 'semana' | 'mes') => void;
  periodo: (passo: 1 | -1) => void;
  hoje: () => void;
  buscar: () => void;
};

/** Uma tecla só: D, S e M trocam a visão, [ e ] o período, H volta para hoje e / leva à busca. */
export function useAtalhosAgenda(acoes: AtalhosAgenda) {
  const aoTeclar = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if ((e.target as Element | null)?.closest?.(CAMPOS) || !atalhosLigados() || camadaAberta()) return;
    const feito = {
      d: () => acoes.visao('timeline'), s: () => acoes.visao('semana'), m: () => acoes.visao('mes'),
      '[': () => acoes.periodo(-1), ']': () => acoes.periodo(1), h: () => acoes.hoje(), '/': () => acoes.buscar(),
    }[e.key.toLowerCase()];
    if (!feito) return;
    e.preventDefault();
    feito();
  });
  useEffect(() => {
    const ouvir = (e: globalThis.KeyboardEvent) => aoTeclar(e);
    document.addEventListener('keydown', ouvir);
    return () => document.removeEventListener('keydown', ouvir);
  }, []);
}

type Posicao = { coluna: number; linha: number };

/** Mover o cursor não abre o formulário. Home e End respeitam as bordas do dia, inclusive 23:45. */
export function posicaoPelaTecla(atual: Posicao, tecla: string, colunas: number, linhas: number): Posicao | null {
  let { linha, coluna } = atual;
  switch (tecla) {
    case 'ArrowUp': linha--; break;
    case 'ArrowDown': linha++; break;
    case 'ArrowLeft': coluna--; break;
    case 'ArrowRight': coluna++; break;
    case 'PageUp': linha -= 4; break;
    case 'PageDown': linha += 4; break;
    case 'Home': linha = 0; break;
    case 'End': linha = linhas - 1; break;
    default: return null;
  }
  return {
    linha: Math.max(0, Math.min(linhas - 1, linha)),
    coluna: Math.max(0, Math.min(colunas - 1, coluna)),
  };
}

/** Uma tecla Tab entra na grade, sem criar dezenas de botões para cada intervalo de 15 minutos. */
export function useHorariosAgenda(dia: string, janela: Janela, colunas: number, agoraTop: number | null) {
  const [cursor, definir] = useState<{ dia: string; hora: string; coluna: number }>();
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  const horarios = horariosDoDia(janela);
  const inicial = horaDoClique(agoraTop ?? 0, janela);
  const hora = cursor?.dia === dia && horarios.includes(cursor.hora) ? cursor.hora : inicial;
  const coluna = Math.max(0, Math.min(cursor?.coluna ?? 0, colunas - 1));
  const linha = horarios.indexOf(hora);
  const mover = useRef(false);

  useLayoutEffect(() => {
    if (!mover.current) return;
    mover.current = false;
    const alvo = botoes.current[coluna];
    alvo?.focus({ preventScroll: true });
    alvo?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [cursor, coluna]);

  return {
    hora,
    botao: (i: number) => ({
      ref: (el: HTMLButtonElement | null) => { botoes.current[i] = el; },
      tabIndex: i === coluna ? 0 : -1,
      style: { top: linha * TL_HOUR_H / 4, height: TL_HOUR_H / 4, scrollMarginTop: 54 },
      'aria-keyshortcuts': 'ArrowUp ArrowDown ArrowLeft ArrowRight Home End PageUp PageDown',
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
        if (semAtalhos(e)) return;
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
        const destino = posicaoPelaTecla({ coluna: i, linha }, e.key, colunas, horarios.length);
        if (!destino) return;
        e.preventDefault();
        mover.current = true;
        definir({ dia, hora: horarios[destino.linha], coluna: destino.coluna });
      },
    }),
  };
}
