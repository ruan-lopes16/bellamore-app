/**
 * Texto das respostas do Assistente, em pedaços: a tela põe negrito no que é `forte` e esconde o
 * que é `valor` quando o modo de privacidade está ligado.
 */
import { formatarMoeda } from '../moeda';

export type Trecho = { t: string; tom?: 'forte' | 'valor' };
export type Frase = Trecho[];

export const forte = (t: string): Trecho => ({ t, tom: 'forte' });
export const dinheiro = (v: number): Trecho => ({ t: formatarMoeda(v), tom: 'valor' });
export const frase = (...partes: (string | Trecho)[]): Frase => partes.map(p => (typeof p === 'string' ? { t: p } : p));
export const textoPuro = (f: Frase): string => f.map(p => p.t).join('');

/** 37.5 → '37,5%'. */
export const porcento = (v: number): string => `${String(Math.round(v * 100) / 100).replace('.', ',')}%`;
export const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;
/** ['outubro', 'novembro'] → 'outubro e novembro'. */
export const lista = (itens: string[]): string =>
  itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
