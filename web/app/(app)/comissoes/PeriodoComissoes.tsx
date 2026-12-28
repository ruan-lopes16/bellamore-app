'use client';

/** Período das duas telas de Comissões: Dia a Ano e, ao lado, as setas (ou os sete dias da semana, no Dia). */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SeletorMes } from '@/components/SeletorMes';
import {
  DIAS_SEMANA_ABREV, PERIODOS_COMISSAO, diaDaSemana, diasEntre, rotuloDataBR, rotuloDiaExtenso, rotuloPeriodoComissao, somarDias,
  type Limites, type PeriodoComissao,
} from '@shared/periodos';

/** Linha de apoio do cabeçalho: as datas que o período cobre. */
export function datasDoPeriodo(l: Limites): string {
  return l.startDate === l.endDate ? rotuloDiaExtenso(l.startDate) : `De ${rotuloDataBR(l.startDate)} a ${rotuloDataBR(l.endDate)}`;
}

/** A linha de períodos rola no celular: a opção escolhida fica inteira à vista. */
export const mostrarOpcao = (botao: HTMLElement) => botao.scrollIntoView?.({ block: 'nearest', inline: 'center' });

export function PeriodoComissoes({ periodo, limites, hoje, deslocamento, onPeriodo, onDeslocar }: {
  periodo: PeriodoComissao;
  limites: Limites;
  hoje: string;
  /** 0 = período atual. Nunca passa disso: não há comissão no futuro. */
  deslocamento: number;
  onPeriodo: (p: PeriodoComissao) => void;
  onDeslocar: (d: number) => void;
}) {
  const podeAvancar = deslocamento < 0;
  const domingo = somarDias(limites.startDate, -diaDaSemana(limites.startDate));
  const semana = Array.from({ length: 7 }, (_, i) => somarDias(domingo, i));

  return (
    <>
      <div className="ag-visao cms-periodos" role="group" aria-label="Período">
        {PERIODOS_COMISSAO.map(p => (
          <button key={p.key} type="button" aria-pressed={periodo === p.key} onClick={e => { onPeriodo(p.key); mostrarOpcao(e.currentTarget); }}>{p.label}</button>
        ))}
      </div>
      {periodo === 'dia' ? (
        <div className="cms-dias" role="group" aria-label="Dia">
          <button type="button" className="cms-dias-seta" onClick={() => onDeslocar(deslocamento - 1)} aria-label="Dia anterior"><ChevronLeft size={18} strokeWidth={2.4}/></button>
          {semana.map(d => (
            <button key={d} type="button" disabled={d > hoje} aria-pressed={d === limites.startDate} aria-current={d === hoje ? 'date' : undefined}
              aria-label={rotuloDataBR(d)} onClick={() => onDeslocar(diasEntre(hoje, d))}>
              <span>{DIAS_SEMANA_ABREV[diaDaSemana(d)]}</span><b>{Number(d.slice(8, 10))}</b>
            </button>
          ))}
          <button type="button" className="cms-dias-seta" onClick={() => onDeslocar(deslocamento + 1)} disabled={!podeAvancar} aria-label="Próximo dia"><ChevronRight size={18} strokeWidth={2.4}/></button>
        </div>
      ) : (
        <SeletorMes rotulo={rotuloPeriodoComissao(periodo, limites)} setas={['Período anterior', 'Próximo período']}
          onAnterior={() => onDeslocar(deslocamento - 1)}
          onSeguinte={podeAvancar ? () => onDeslocar(deslocamento + 1) : null}/>
      )}
    </>
  );
}
