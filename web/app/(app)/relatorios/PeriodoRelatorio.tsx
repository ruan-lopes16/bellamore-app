'use client';

/** Período dos Relatórios: as opções numa linha e, ao lado, as setas ou as datas do intervalo. */
import { CampoData } from '@/components/CampoData';
import { SeletorMes } from '@/components/SeletorMes';
import { mostrarOpcao } from '@/app/(app)/comissoes/PeriodoComissoes';
import { PERIODOS_RELATORIO, hojeBRT, rotuloDoPeriodo, type Limites, type PeriodoRelatorio as Periodo } from '@shared/periodos';

/** "Mês anterior" e "Próximo mês" são as setas do Mês, que também vão mais para trás. */
const OPCOES = PERIODOS_RELATORIO.filter(p => p.key !== 'mes_anterior' && p.key !== 'proximo_mes');
const SETAS: Partial<Record<Periodo, [string, string]>> = {
  semana: ['Semana anterior', 'Próxima semana'], mes: ['Mês anterior', 'Próximo mês'], ano: ['Ano anterior', 'Próximo ano'],
};

type Intervalo = { ini: string; fim: string };

export function PeriodoRelatorio({ periodo, limites, onPeriodo, onAnterior, onSeguinte, custom, onCustom, geral, onGeral, inicioRegistros }: {
  periodo: Periodo;
  limites: Limites;
  onPeriodo: (p: Periodo) => void;
  onAnterior: () => void;
  onSeguinte: (() => void) | null;
  custom: Intervalo;
  onCustom: (i: Intervalo) => void;
  geral: Intervalo;
  onGeral: (i: Intervalo) => void;
  /** Data do primeiro registro da empresa ('' enquanto carrega). */
  inicioRegistros: string;
}) {
  const hoje = hojeBRT();
  const noMaximoHoje = (v: string) => (v > hoje ? hoje : v);
  const setas = SETAS[periodo];
  const ehGeral = periodo === 'geral';
  const intervalo = ehGeral ? geral : custom;

  /** A ponta que passar da outra leva a outra junto. */
  function trocar(ponta: 'ini' | 'fim', v: string) {
    const d = noMaximoHoje(v);
    const novo = ponta === 'ini' ? { ini: d, fim: d > intervalo.fim ? d : intervalo.fim } : { ini: d < intervalo.ini ? d : intervalo.ini, fim: d };
    (ehGeral ? onGeral : onCustom)(novo);
  }

  return (
    <>
      <div className="ag-visao cms-periodos" role="group" aria-label="Período">
        {OPCOES.map(p => <button key={p.key} type="button" aria-pressed={periodo === p.key} onClick={e => { onPeriodo(p.key); mostrarOpcao(e.currentTarget); }}>{p.label}</button>)}
      </div>
      {setas && <SeletorMes rotulo={rotuloDoPeriodo(periodo, limites)} setas={setas} onAnterior={onAnterior} onSeguinte={onSeguinte}/>}
      {(ehGeral || periodo === 'custom') && (
        <div className="fin-datas">
          <CampoData rotulo={ehGeral ? 'Data inicial da visão geral' : 'Data inicial'} valor={intervalo.ini}
            min={ehGeral ? inicioRegistros || undefined : undefined} max={intervalo.fim} onChange={v => trocar('ini', v)}/>
          <span className="bm-faixa-apoio">até</span>
          <CampoData rotulo={ehGeral ? 'Data final da visão geral' : 'Data final'} valor={intervalo.fim}
            min={intervalo.ini} max={hoje} onChange={v => trocar('fim', v)}/>
          {ehGeral && inicioRegistros && (geral.ini !== inicioRegistros || geral.fim !== hoje) && (
            <button type="button" className="pc-link" onClick={() => onGeral({ ini: inicioRegistros, fim: hoje })}>Desde o início</button>
          )}
        </div>
      )}
    </>
  );
}
