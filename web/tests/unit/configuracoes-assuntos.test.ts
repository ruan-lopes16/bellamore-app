/** Regras puras da tela de Configurações: o que falta salvar, horários e as preferências do aparelho. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CAMPOS_VAZIOS, HORARIO_DEFAULT, assuntosAlterados, diaComHorarioInvalido, diasAbertosNoMes, diasValidos, formDaEmpresa, horasPorSemana, listarNomes,
} from '@/app/(app)/configuracoes/tipos';
import {
  APARELHO_NOFLASH_SCRIPT, atalhosLigados, definirAtalhos, definirMenosMovimento, definirTemaEscuro, menosMovimento, movimentoReduzido, temaEscuro,
} from '@/lib/aparelho';
import { forcaSenha } from '@/lib/senha';
import { colunasAlteradas } from '@shared/configuracoes-empresa';

const base = { ...CAMPOS_VAZIOS, nome: 'Bella', horarios: HORARIO_DEFAULT };

describe('o que falta salvar', () => {
  it('nada mudou: nenhum assunto', () => {
    expect(assuntosAlterados(base, { ...base })).toEqual([]);
  });
  it('cada campo aponta o próprio assunto, na ordem do índice', () => {
    expect(assuntosAlterados(base, { ...base, reservaAtiva: !base.reservaAtiva, nome: 'Outra', metaMensal: '9.000,00' })).toEqual(['dados', 'meta', 'reserva']);
  });
  it('repasse da taxa fica em Cartões; as outras regras, em Saldo', () => {
    const r = base.regrasSaldo;
    expect(assuntosAlterados(base, { ...base, regrasSaldo: { ...r, repassePermitido: !r.repassePermitido } })).toEqual(['cartoes']);
    expect(assuntosAlterados(base, { ...base, regrasSaldo: { ...r, pagaExtras: !r.pagaExtras } })).toEqual(['saldo']);
  });
  it('frase com vírgula e "e"', () => {
    expect(listarNomes(['Horários'])).toBe('Horários');
    expect(listarNomes(['Dados do estúdio', 'Horários', 'Meta do mês'])).toBe('Dados do estúdio, Horários e Meta do mês');
  });
  it('só as colunas mexidas vão para o banco', () => {
    const antes = formDaEmpresa(base), depois = formDaEmpresa({ ...base, telefone: '(11) 90000-0000' });
    expect(colunasAlteradas(antes.dados, depois.dados)).toEqual({ telefone: '(11) 90000-0000' });
    expect(colunasAlteradas(antes.taxas, depois.taxas)).toEqual({});
  });
});

describe('validade e horários', () => {
  it('validade do saldo: inteiro maior que zero', () => {
    expect(['30', ' 7 ', '0', '-1', '1,5', '', 'x'].map(diasValidos)).toEqual([30, 7, null, null, null, null, null]);
  });
  const dia = (inicio: string, fim: string, aberto = true) => ({ aberto, inicio, fim });
  const semana = {
    ...HORARIO_DEFAULT,
    seg: dia('09:00', '18:30'), ter: dia('', '', false), qua: dia('', '', false), qui: dia('', '', false),
    sex: dia('', '', false), sab: dia('09:00', '13:00'), dom: dia('', '', false),
  };
  it('soma as horas dos dias abertos', () => {
    expect(horasPorSemana(semana)).toBe('13 horas e 30 minutos');
  });
  it('aponta o dia em que fechar vem antes de abrir', () => {
    expect(diaComHorarioInvalido(semana)).toBeNull();
    expect(diaComHorarioInvalido({ ...semana, sab: dia('13:00', '09:00') })).toBe('Sábado');
    expect(diaComHorarioInvalido({ ...semana, ter: dia('13:00', '09:00', false) })).toBeNull();
  });
  it('dias abertos no mês: segundas e sábados de dezembro de 2026', () => {
    expect(diasAbertosNoMes(semana, '2026-12-27')).toBe(8);
  });
});

describe('preferências do aparelho', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.className = ''; });
  it('padrão: tema claro, com movimento e com atalhos', () => {
    expect([temaEscuro(), menosMovimento(), atalhosLigados()]).toEqual([false, false, true]);
  });
  it('cada escolha fica guardada e vale na hora', () => {
    definirTemaEscuro(true); definirMenosMovimento(true); definirAtalhos(false);
    expect([temaEscuro(), menosMovimento(), atalhosLigados(), movimentoReduzido()]).toEqual([true, true, false, true]);
    expect([...document.documentElement.classList].sort()).toEqual(['calmo', 'dark']);
  });
  it('a tela já abre no tema e no movimento escolhidos', () => {
    localStorage.setItem('bellamore_dark_mode', 'true');
    localStorage.setItem('bellamore_menos_movimento', 'true');
    new Function(APARELHO_NOFLASH_SCRIPT)();
    expect([...document.documentElement.classList].sort()).toEqual(['calmo', 'dark']);
  });
});

describe('força da senha', () => {
  it('sem o tamanho mínimo não há nível; depois sobe com letras, números e símbolos', () => {
    expect(forcaSenha('Ab1!').nivel).toBe(0);
    expect(['abcdefgh', 'abcdefg1', 'Abcdefg1', 'Abcdef1!'].map(s => forcaSenha(s).texto)).toEqual(['Fraca', 'Razoável', 'Boa', 'Ótima']);
  });
});
