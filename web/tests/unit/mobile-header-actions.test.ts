import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
const headerPages = [
  'app/(app)/clientes/page.tsx',
  'app/(app)/financeiro/page.tsx',
  'app/(app)/servicos/page.tsx',
  'app/(app)/pacotes/page.tsx',
  'app/(app)/equipe/page.tsx',
  'app/(app)/comissoes/ComissoesGestorView.tsx',
  'app/(app)/relatorios/page.tsx',
  'app/(app)/estoque/page.tsx',
  'app/(app)/agenda/page.tsx',
];

describe('mobile header actions', () => {
  it('every header follows the single standard: CabecalhoTela, export as icon next to the eye (2026-12)', () => {
    const exportButton = read('components/ExportButton.tsx');
    // Menu de exportar em camada própria: nunca fica atrás de textos ou cards.
    expect(exportButton).toContain('createPortal(');

    for (const page of headerPages) {
      expect(read(page), page).toContain('<CabecalhoTela');
      expect(read(page), page).toContain('variant="icone"');
    }
  });

  it('keeps the stock controls readable and gives the agenda timeline more content width', () => {
    const stock = read('app/(app)/estoque/page.tsx');
    const agenda = read('app/(app)/agenda/page.tsx');

    expect(stock).toContain('bm-mobile-stock-actions');
    // Redesign Fichário (2026-12): o botão "Histórico geral" virou a aba Movimentações.
    expect(stock).toContain("label: 'Movimentações'");
    expect(agenda).toContain('w-10 md:w-12');
    expect(agenda).toContain('whitespace-nowrap');
  });

  it('a Comanda usa o cabeçalho padrão e troca a visão (Dia, Semana, Mês) no topo da lista', () => {
    const comanda = read('app/(app)/comanda/page.tsx');
    expect(comanda).toContain('<CabecalhoTela');
    expect(comanda).toContain('<ListaComandas');
    expect(read('app/(app)/comanda/ListaComandas.tsx')).toContain('bm-comanda-view-toggle');
  });
});
