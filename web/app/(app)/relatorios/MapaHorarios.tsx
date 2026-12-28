'use client';

/** Dia da semana por hora: quanto mais cheia a cor, mais atendimentos aconteciam ali. */
import { useState, type CSSProperties } from 'react';
import type { MapaHorarios as Mapa } from '@shared/relatorios';
import { DIAS_SEMANA_ABREV } from '@shared/periodos';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const atendimentos = (n: number) => `${n} ${n === 1 ? 'atendimento' : 'atendimentos'}`;

export function MapaHorarios({ mapa }: { mapa: Mapa }) {
  const [lida, setLida] = useState<{ dia: number; hora: number } | null>(null);
  const alvo = lida ?? mapa.pico;
  const n = alvo ? mapa.celulas[`${alvo.dia}-${alvo.hora}`] ?? 0 : 0;
  return (
    <>
      <table className="rel-mapa" style={{ '--n': mapa.horas.length } as CSSProperties} onPointerLeave={() => setLida(null)}>
        <caption className="sr-only">Atendimentos por dia da semana e hora</caption>
        <thead>
          <tr><td/>{mapa.horas.map(h => <th key={h} scope="col">{h}<span>h</span></th>)}</tr>
        </thead>
        <tbody>
          {mapa.dias.map(d => (
            <tr key={d}>
              <th scope="row">{DIAS_SEMANA_ABREV[d]}</th>
              {mapa.horas.map(h => {
                const v = mapa.celulas[`${d}-${h}`] ?? 0;
                return (
                  <td key={h} data-lida={lida?.dia === d && lida.hora === h || undefined} onPointerEnter={() => setLida({ dia: d, hora: h })}>
                    <i style={{ '--v': `${mapa.maior > 0 ? (v / mapa.maior) * 100 : 0}%` } as CSSProperties}><span className="sr-only">{v}</span></i>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rel-mapa-pe">
        {alvo && <p className="rel-leitura"><span>{lida ? '' : 'Pico: '}{DIAS[alvo.dia]}, {alvo.hora}h</span> <b>{atendimentos(n)}</b></p>}
        <span className="rel-escala" aria-hidden>Vazio <i/> Cheio</span>
      </div>
    </>
  );
}
