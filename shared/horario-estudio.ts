/**
 * @file horario-estudio.ts
 * Horário de funcionamento do estúdio (`empresas.horario_funcionamento`): dias, padrão e as contas
 * que Configurações mostra no web e no app. Sem acesso ao banco.
 */
import { diaDaSemana, somarDias, ultimoDiaDoMes } from './periodos';

export type DiaSemana = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';
export type HorarioDia = { aberto: boolean; inicio: string; fim: string };
export type Horarios = Record<DiaSemana, HorarioDia>;

export const DIAS: { key: DiaSemana; label: string }[] = [
  { key: 'seg', label: 'Segunda-feira' },
  { key: 'ter', label: 'Terça-feira' },
  { key: 'qua', label: 'Quarta-feira' },
  { key: 'qui', label: 'Quinta-feira' },
  { key: 'sex', label: 'Sexta-feira' },
  { key: 'sab', label: 'Sábado' },
  { key: 'dom', label: 'Domingo' },
];
/** Ordem de `Date.getDay()`: domingo é 0. */
const POR_NUMERO: DiaSemana[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

export const HORARIO_DEFAULT: Horarios = {
  seg: { aberto: true, inicio: '08:00', fim: '18:00' },
  ter: { aberto: true, inicio: '08:00', fim: '18:00' },
  qua: { aberto: true, inicio: '08:00', fim: '18:00' },
  qui: { aberto: true, inicio: '08:00', fim: '18:00' },
  sex: { aberto: true, inicio: '08:00', fim: '18:00' },
  sab: { aberto: true, inicio: '08:00', fim: '13:00' },
  dom: { aberto: false, inicio: '08:00', fim: '12:00' },
};

/** "09:30" → 570. Campo vazio ou incompleto → null. */
export function minutosDoDia(hora: string): number | null {
  const m = /^(\d{2}):(\d{2})/.exec(hora);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minutos abertos no dia; fechado ou com horário incompleto conta zero. */
function minutosAbertos(h: HorarioDia): number {
  const de = minutosDoDia(h.inicio), ate = minutosDoDia(h.fim);
  return h.aberto && de !== null && ate !== null ? Math.max(0, ate - de) : 0;
}

/** "52 horas", "52 horas e 30 minutos". */
export function horasPorSemana(h: Horarios): string {
  const total = DIAS.reduce((t, d) => t + minutosAbertos(h[d.key]), 0);
  const horas = Math.floor(total / 60), min = total % 60;
  return `${horas} ${horas === 1 ? 'hora' : 'horas'}${min ? ` e ${min} minutos` : ''}`;
}

/** Primeiro dia aberto cujo fim não vem depois do início. */
export function diaComHorarioInvalido(h: Horarios): string | null {
  return DIAS.find(d => h[d.key].aberto && minutosAbertos(h[d.key]) === 0)?.label ?? null;
}

/** A barra de cada dia vai das 6h às 22h, ou mais, se algum dia abrir antes ou fechar depois. */
export function faixaDaSemana(h: Horarios): [number, number] {
  const horas = DIAS.flatMap(({ key }) => (h[key].aberto ? [minutosDoDia(h[key].inicio), minutosDoDia(h[key].fim)] : []))
    .filter((m): m is number => m !== null);
  return [Math.min(360, ...horas), Math.max(1320, ...horas)];
}

/** Terça a sexta com o mesmo horário da segunda. */
export function repetirSegunda(h: Horarios): Horarios {
  return { ...h, ter: { ...h.seg }, qua: { ...h.seg }, qui: { ...h.seg }, sex: { ...h.seg } };
}

/** Quantos dias o estúdio abre no mês de `hoje` ("2026-12-27"). */
export function diasAbertosNoMes(h: Horarios, hoje: string): number {
  const mes = hoje.slice(0, 7), fim = ultimoDiaDoMes(mes);
  let n = 0;
  for (let dia = `${mes}-01`; dia <= fim; dia = somarDias(dia, 1)) if (h[POR_NUMERO[diaDaSemana(dia)]].aberto) n++;
  return n;
}
