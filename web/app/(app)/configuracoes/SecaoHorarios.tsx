'use client';

import type { CSSProperties } from 'react';
import { Clock, Copy } from 'lucide-react';
import { Interruptor } from '@/components/Campos';
import { DIAS, horasPorSemana, minutosDoDia, type DiaSemana, type HorarioDia, type Horarios } from './tipos';

/** A barra de cada dia vai das 6h às 22h, ou mais, se algum dia abrir antes ou fechar depois. */
function faixa(h: Horarios): [number, number] {
  const horas = DIAS.flatMap(({ key }) => (h[key].aberto ? [minutosDoDia(h[key].inicio), minutosDoDia(h[key].fim)] : []))
    .filter((m): m is number => m !== null);
  return [Math.min(360, ...horas), Math.max(1320, ...horas)];
}

export function SecaoHorarios({ horarios, mudar }: { horarios: Horarios; mudar: (h: Horarios) => void }) {
  const [de, ate] = faixa(horarios);
  function mudarDia(dia: DiaSemana, parte: Partial<HorarioDia>) {
    mudar({ ...horarios, [dia]: { ...horarios[dia], ...parte } });
  }
  function repetirSegunda() {
    const seg = horarios.seg;
    mudar({ ...horarios, ter: { ...seg }, qua: { ...seg }, qui: { ...seg }, sex: { ...seg } });
  }

  return (
    <>
      <ul className="cf-dias">
        {DIAS.map(({ key, label }) => {
          const h = horarios[key];
          const inicio = minutosDoDia(h.inicio) ?? de, fim = minutosDoDia(h.fim) ?? de;
          const invertido = h.aberto && fim <= inicio;
          return (
            <li key={key} className={h.aberto ? undefined : 'fechado'}>
              <Interruptor ligado={h.aberto} rotulo={`Abrir ${label.toLowerCase()}`} onChange={v => mudarDia(key, { aberto: v })}/>
              <b>{label}</b>
              {h.aberto ? (
                <>
                  <span className="cf-das">
                    <input type="time" className="pc-entrada" value={h.inicio} aria-label={`${label}, abre às`} aria-invalid={invertido || undefined}
                      onChange={e => mudarDia(key, { inicio: e.target.value })}/>
                    <span aria-hidden>até</span>
                    <input type="time" className="pc-entrada" value={h.fim} aria-label={`${label}, fecha às`} aria-invalid={invertido || undefined}
                      onChange={e => mudarDia(key, { fim: e.target.value })}/>
                  </span>
                  <span className="cf-faixa" aria-hidden
                    style={{ '--de': (inicio - de) / (ate - de), '--ate': (Math.max(inicio, fim) - de) / (ate - de) } as CSSProperties}><i/></span>
                </>
              ) : <span className="cf-fechado">Fechado</span>}
            </li>
          );
        })}
      </ul>
      <div className="cf-resumo">
        <p><Clock size={17} aria-hidden/> Aberto <b>{horasPorSemana(horarios)}</b> por semana</p>
        <button type="button" className="cmd-botao pequeno" onClick={repetirSegunda}>
          <Copy size={15} aria-hidden/> Usar o horário de segunda até sexta
        </button>
      </div>
    </>
  );
}
