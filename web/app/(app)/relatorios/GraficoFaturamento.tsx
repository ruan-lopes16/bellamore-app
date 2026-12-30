'use client';

/**
 * Faturamento ao longo do período, em barras, com a linha da média. Um ponto de Tab só: as setas
 * andam pelas barras e a leitura embaixo diz a data e o valor. No gráfico por dia, a barra abre a Agenda.
 */
import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Secret, usePrivacy } from '@/components/privacy';
import { rotulosEixoVisiveis } from '@shared/relatorios';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

export type Barra = { chave: string; rotulo: string; valor: number; /** Por extenso, para a leitura: 'sexta, 12/12'. */ nome: string };

export function GraficoFaturamento({ barras, media, emCurso, onAbrir }: {
  barras: Barra[];
  media: number;
  /** Índice da barra que ainda não fechou (hachurada: não é queda). −1 = nenhuma. */
  emCurso: number;
  onAbrir?: (chave: string) => void;
}) {
  const { hidden } = usePrivacy();
  const [apontada, setApontada] = useState<number | null>(null);
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  const maior = Math.max(...barras.map(b => b.valor), 1);
  const melhor = barras.reduce((m, b, i) => (b.valor > barras[m].valor ? i : m), 0);
  const parada = apontada ?? (emCurso >= 0 ? emCurso : melhor);
  const visiveis = new Set(rotulosEixoVisiveis(barras.length, 12));
  const lida = barras[apontada ?? melhor];

  function andar(e: KeyboardEvent, i: number) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const n = barras.length;
    const destino = e.key === 'ArrowRight' ? Math.min(i + 1, n - 1) : e.key === 'ArrowLeft' ? Math.max(i - 1, 0)
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (destino === null) return;
    e.preventDefault();
    botoes.current[destino]?.focus();
  }

  return (
    <>
      <div className="rel-barras" role="group" aria-label="Faturamento, barra por barra" onPointerLeave={() => setApontada(null)}
        style={{ '--n': barras.length, '--media': media / maior } as CSSProperties} data-muitas={barras.length > 14 || undefined}>
        {barras.map((b, i) => (
          <button key={b.chave} ref={el => { botoes.current[i] = el; }} type="button" tabIndex={i === parada ? 0 : -1}
            aria-label={`${b.nome}${hidden ? '' : `: ${fmtBRL(b.valor)}`}`} data-lida={i === apontada || undefined} data-curso={i === emCurso || undefined}
            onKeyDown={e => andar(e, i)} onClick={() => (onAbrir ? onAbrir(b.chave) : setApontada(i))}
            onPointerEnter={() => setApontada(i)} onFocus={() => setApontada(i)} onBlur={() => setApontada(null)}>
            <span><i style={{ height: b.valor > 0 ? `max(3px, ${(b.valor / maior) * 100}%)` : 0, animationDelay: `${Math.min(i, 30) * 12}ms` }}/></span>
            <small>{visiveis.has(i) ? b.rotulo : ''}</small>
          </button>
        ))}
        {media > 0 && barras.length > 1 && <i className="rel-media" aria-hidden/>}
      </div>
      <p className="rel-leitura">
        <span>{apontada === null && barras.length > 1 ? 'Melhor: ' : ''}{lida.nome}</span> <b><Secret>{fmtBRL(lida.valor)}</Secret></b>
        {emCurso >= 0 && (apontada ?? melhor) === emCurso && <small>ainda em andamento</small>}
        {onAbrir && <small className="rel-dica">toque na barra para abrir o dia na Agenda</small>}
      </p>
    </>
  );
}
