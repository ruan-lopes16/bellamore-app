'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatarMoeda } from '@shared/moeda';
import { usePrivacy } from './privacy';

type Props = {
  atual: number[];
  anterior: number[];
  totalDias: number;
  rotuloAtual: string;
  rotuloAnterior: string;
  /** Meta do mês: linha tracejada. Some quando está tão acima que achataria as curvas. */
  meta?: number;
  tema?: 'escuro' | 'claro';
};

const LARGURA = 600;
const ALTURA = 144;

/** Tangentes monotônicas mantêm os pontos diários e evitam picos artificiais entre dois dias iguais. */
function caminho(serie: number[], x: (i: number) => number, y: (v: number) => number) {
  const inclinacao = (i: number) => {
    if (i === 0 || i === serie.length - 1) return 0;
    const esquerda = serie[i] - serie[i - 1];
    const direita = serie[i + 1] - serie[i];
    return esquerda * direita <= 0 ? 0 : 2 * esquerda * direita / (esquerda + direita);
  };
  return serie.map((v, i) => {
    if (!i) return `M0 ${y(v)}`;
    const a = y(serie[i - 1] + inclinacao(i - 1) / 3);
    const b = y(v - inclinacao(i) / 3);
    return `C${x(i - 2/3)} ${a} ${x(i - 1/3)} ${b} ${x(i)} ${y(v)}`;
  }).join(' ');
}

function valor(v: number | undefined) {
  return v == null ? '—' : formatarMoeda(v);
}

/** Compara o acumulado do mesmo dia em dois meses, sem projetar receita nos dias futuros. */
export function LinhaDesempenho({ atual, anterior, totalDias, rotuloAtual, rotuloAnterior, meta, tema = 'escuro' }: Props) {
  const { hidden } = usePrivacy();
  const [dia, selecionar] = useState<number | null>(null);
  const fim = Math.max(totalDias, anterior.length, atual.length, 2) - 1;
  const pico = Math.max(1, ...atual, ...anterior);
  const alvo = meta && meta > 0 && meta <= pico * 2.2 ? meta : null;
  const max = Math.max(pico, alvo ?? 0) * 1.08;
  const min = Math.min(0, ...atual, ...anterior);
  const limitar = (i: number) => Math.max(0, Math.min(i, fim));
  const x = (i: number) => i / fim * LARGURA;
  const y = (v: number) => ALTURA - 1 - (v - min) / (max - min) * (ALTURA - 3);
  const linha = caminho(atual, x, y);
  const indice = limitar(dia ?? atual.length - 1);
  const ponto = atual[indice] ?? anterior[indice];
  const posicao = `${indice / fim * 100}%`;
  const marcas = [1, 5, 10, 15, 20, 25].filter(d => d <= fim).concat(fim + 1);

  function peloTeclado(evento: KeyboardEvent<HTMLDivElement>) {
    if (hidden) return;
    const atalhos: Record<string, number | null> = {
      Home: 0, End: fim, Escape: null, ArrowLeft: indice - 1, ArrowDown: indice - 1,
      ArrowRight: indice + 1, ArrowUp: indice + 1,
    };
    if (!Object.hasOwn(atalhos, evento.key)) return;
    evento.preventDefault();
    const proximo = atalhos[evento.key];
    selecionar(proximo === null ? null : limitar(proximo));
  }

  function peloPonteiro(evento: PointerEvent<HTMLDivElement>) {
    if (hidden) return;
    const { left, width } = evento.currentTarget.getBoundingClientRect();
    if (width > 0) selecionar(limitar(Math.round((evento.clientX - left) / width * fim)));
  }

  return (
    <div className={`curva ${tema}`} data-privado={hidden}>
      <div className="grafico touch-pan-y" role="slider" tabIndex={hidden ? -1 : 0}
        aria-label="Receita acumulada por dia" aria-hidden={hidden} aria-valuemin={1}
        aria-valuemax={fim + 1} aria-valuenow={indice + 1}
        aria-valuetext={hidden ? 'Oculto' : `Dia ${indice + 1}, ${rotuloAtual} ${valor(atual[indice])}, ${rotuloAnterior} ${valor(anterior[indice])}`}
        onKeyDown={peloTeclado}
        onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) peloPonteiro(e); }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') selecionar(null); }}
        onPointerDown={e => { e.currentTarget.focus({ preventScroll: true }); peloPonteiro(e); }}
        onPointerCancel={() => selecionar(null)} onBlur={() => selecionar(null)}>
        <svg viewBox={`0 0 ${LARGURA} ${ALTURA}`} preserveAspectRatio="none" aria-hidden>
          {(alvo === null ? [8, 53, 98, 143] : [53, 98, 143]).map(n => (
            <path key={n} d={`M0 ${n}H${LARGURA}`} stroke="var(--grade)" strokeDasharray="3 4" />
          ))}
          {anterior.length > 0 && (
            <path d={caminho(anterior, x, y)} fill="none" stroke="var(--passada)" strokeWidth="1.8" strokeDasharray="5 5" />
          )}
          {atual.length > 0 && (
            <g className="serie">
              <path d={`${linha} V${y(0)}H0Z`} fill="var(--tinta)" opacity=".085" />
              <path d={linha} fill="none" stroke="var(--tinta)" strokeWidth="2.7" strokeLinecap="round" />
            </g>
          )}
        </svg>
        {alvo !== null && <span className="linha-meta" style={{ top: `${y(alvo) / ALTURA * 100}%` }} aria-hidden><b>Meta</b></span>}
        {ponto != null && <i className="ponto" style={{ left: posicao, top: `${y(ponto) / ALTURA * 100}%` }} />}
        {dia !== null && !hidden && (
          <>
            <div className="cursor-dia" style={{ left: posicao }} />
            <div className="valor-dia" style={{ left: `clamp(0px, calc(${posicao} - 77px), 100% - 154px)` }} aria-hidden>
              <strong>Dia {indice + 1}</strong>
              <div>{rotuloAtual.slice(0, 3)}<span>{valor(atual[indice])}</span></div>
              <div>{rotuloAnterior.slice(0, 3)}<span>{valor(anterior[indice])}</span></div>
            </div>
          </>
        )}
      </div>
      <div className="datas" aria-hidden>
        {marcas.map(n => <span key={n} style={{ left: `${(n - 1) / fim * 100}%` }}>{String(n).padStart(2, '0')}</span>)}
      </div>
      <div className="legendas"><span>{rotuloAtual}</span><span>{rotuloAnterior}</span></div>
    </div>
  );
}
