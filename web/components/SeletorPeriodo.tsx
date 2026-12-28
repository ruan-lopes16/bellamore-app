'use client';

/**
 * Período das telas do dia a dia (Agenda e Comanda): voltar, nome do período e avançar numa peça só.
 * Tocar no nome abre um calendário para pular direto para qualquer dia. No calendário, as setas
 * andam pelos dias, Page Up e Page Down pelos meses, Enter escolhe e Esc fecha.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { DIAS_SEMANA_ABREV, gradeCalendarioMes, hojeBRT, rotuloDiaExtenso, rotuloMesAno, somarDias, somarMeses, ultimoDiaDoMes, diaDaSemana } from '@shared/periodos';

type Props = {
  /** Dia escolhido ('yyyy-MM-dd'). */
  dia: string;
  rotulo: string;
  /** Nome do período para os botões: "dia", "semana" ou "mês". */
  periodo: 'dia' | 'semana' | 'mês';
  aoPassar: (passo: 1 | -1) => void;
  aoEscolher: (dia: string) => void;
  className?: string;
};

const NOMES = { dia: ['Dia anterior', 'Próximo dia'], semana: ['Semana anterior', 'Próxima semana'], 'mês': ['Mês anterior', 'Próximo mês'] } as const;

export function SeletorPeriodo({ dia, rotulo, periodo, aoPassar, aoEscolher, className = '' }: Props) {
  const [aberto, abrir] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const [anterior, proximo] = NOMES[periodo];

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) abrir(false); };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberto]);

  function fechar() { abrir(false); botao.current?.focus(); }

  return (
    <div ref={raiz} className={`periodo ${className}`}
      onBlur={e => { if (e.relatedTarget && !raiz.current?.contains(e.relatedTarget as Node)) abrir(false); }}>
      <button type="button" className="periodo-seta" aria-label={anterior} title={`${anterior} ( [ )`} onClick={() => aoPassar(-1)}><ChevronLeft size={18} /></button>
      <button ref={botao} type="button" className="periodo-nome" aria-haspopup="dialog" aria-expanded={aberto}
        aria-label={`${rotulo}. Escolher outro dia`} onClick={() => abrir(!aberto)}>
        {rotulo}<CalendarDays size={15} />
      </button>
      <button type="button" className="periodo-seta" aria-label={proximo} title={`${proximo} ( ] )`} onClick={() => aoPassar(1)}><ChevronRight size={18} /></button>
      {aberto && <Calendario dia={dia} aoEscolher={d => { fechar(); aoEscolher(d); }} aoFechar={fechar} />}
    </div>
  );
}

function Calendario({ dia, aoEscolher, aoFechar }: { dia: string; aoEscolher: (d: string) => void; aoFechar: () => void }) {
  const [foco, focar] = useState(dia);
  const [mes, irPara] = useState(dia.slice(0, 7));
  const titulo = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const mover = useRef(true);
  const hoje = hojeBRT();

  useLayoutEffect(() => {
    if (!mover.current) return;
    mover.current = false;
    caixa.current?.querySelector<HTMLElement>(`[data-dia="${foco}"]`)?.focus();
  }, [foco, mes]);

  function passar(n: number) {
    const outro = somarMeses(mes, n);
    irPara(outro);
    focar(noMes(outro, foco));
  }

  function teclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); aoFechar(); return; }
    if (!(e.target as HTMLElement).dataset.dia || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const destino = ({
      ArrowLeft: () => somarDias(foco, -1), ArrowRight: () => somarDias(foco, 1),
      ArrowUp: () => somarDias(foco, -7), ArrowDown: () => somarDias(foco, 7),
      Home: () => somarDias(foco, -diaDaSemana(foco)), End: () => somarDias(foco, 6 - diaDaSemana(foco)),
      PageUp: () => noMes(somarMeses(foco.slice(0, 7), -1), foco), PageDown: () => noMes(somarMeses(foco.slice(0, 7), 1), foco),
    } as Record<string, () => string>)[e.key]?.();
    if (!destino) return;
    e.preventDefault();
    mover.current = true;
    focar(destino);
    irPara(destino.slice(0, 7));
  }

  return (
    <div ref={caixa} role="dialog" aria-labelledby={titulo} className="calendario" onKeyDown={teclar}>
      <div className="calendario-topo">
        <button type="button" aria-label="Mês anterior" onClick={() => passar(-1)}><ChevronLeft size={17} /></button>
        <strong id={titulo} aria-live="polite">{rotuloMesAno(mes)}</strong>
        <button type="button" aria-label="Próximo mês" onClick={() => passar(1)}><ChevronRight size={17} /></button>
      </div>
      <div className="calendario-dias">
        {DIAS_SEMANA_ABREV.map(d => <span key={d} aria-hidden>{d.slice(0, 3)}</span>)}
        {gradeCalendarioMes(mes).map(c => (
          <button key={c.dia} type="button" data-dia={c.dia} tabIndex={c.dia === foco ? 0 : -1}
            className={c.foraDoMes ? 'fora' : undefined} aria-pressed={c.dia === dia} aria-current={c.dia === hoje ? 'date' : undefined}
            aria-label={rotuloDiaExtenso(c.dia)} onClick={() => aoEscolher(c.dia)}>{c.numero}</button>
        ))}
      </div>
      {dia !== hoje && <button type="button" className="calendario-hoje" onClick={() => aoEscolher(hoje)}>Ir para hoje</button>}
    </div>
  );
}

/** O mesmo número de dia em outro mês, ou o último dia quando ele não existe. */
function noMes(mes: string, dia: string): string {
  const ultimo = ultimoDiaDoMes(mes);
  const destino = `${mes}-${dia.slice(8)}`;
  return destino > ultimo ? ultimo : destino;
}
