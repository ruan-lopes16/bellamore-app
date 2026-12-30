import { describe, expect, it } from 'vitest';
import { emPistas } from '@/app/(app)/dashboard/pistas';

const h = (de: number, ate: number, nome: string) => ({ de, ate, nome });
const pistas = (itens: ReturnType<typeof h>[], px: number) => emPistas(itens, a => a.nome, px).map(x => x.pista);

describe('pistas da linha do dia', () => {
  it('horários ao mesmo tempo ficam em pistas diferentes, por mais larga que seja a tela', () => {
    expect(pistas([h(600, 660, 'Ana'), h(630, 690, 'Bia'), h(660, 700, 'Eva')], 10)).toEqual([0, 1, 0]);
  });
  it('atendimento curto com nome comprido: o vizinho desce em vez de escrever por cima', () => {
    const itens = [h(990, 1015, 'Mariana'), h(1015, 1070, 'Fernanda')];
    expect(pistas(itens, 88 / 60)).toEqual([0, 1]);
    expect(pistas(itens, 4)).toEqual([0, 0]);
  });
  it('nenhum nome invade o seguinte na mesma pista', () => {
    const nomes = ['Ana', 'Fernanda', 'Edilaine', 'Li', 'Maria', 'Alessandra'];
    const itens = Array.from({ length: 24 }, (_, i) => h(480 + i * 20, 500 + i * 20, nomes[i % nomes.length]));
    const px = 88 / 60, fim: number[] = [];
    for (const { item, pista } of emPistas(itens, a => a.nome, px)) {
      expect(item.de * px).toBeGreaterThanOrEqual(fim[pista] ?? 0);
      fim[pista] = item.de * px + 4 + item.nome.length * 7.6;
    }
  });
});
