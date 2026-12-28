'use client';

import type { CSSProperties } from 'react';
import { Clock, Copy } from 'lucide-react';
import { Interruptor } from '@/components/Campos';
import { DIAS, faixaDaSemana, horasPorSemana, minutosDoDia, repetirSegunda, type DiaSemana, type HorarioDia, type Horarios } from './tipos';

export function SecaoHorarios({ horarios, mudar }: { horarios: Horarios; mudar: (h: Horarios) => void }) {
  const [de, ate] = faixaDaSemana(horarios);
  function mudarDia(dia: DiaSemana, parte: Partial<HorarioDia>) {
    mudar({ ...horarios, [dia]: { ...horarios[dia], ...parte } });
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
        <button type="button" className="cmd-botao pequeno" onClick={() => mudar(repetirSegunda(horarios))}>
          <Copy size={15} aria-hidden/> Usar o horário de segunda até sexta
        </button>
      </div>
    </>
  );
}
