import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

describe('mobile layout regressions', () => {
  it('reserves the same safe-area space for the page content and bottom navigation', () => {
    const css = read('app/globals.css');
    const layout = read('components/AppLayout.tsx');
    const sidebar = read('components/Sidebar.tsx');

    expect(css).toContain('--bm-mobile-nav-height');
    expect(css).toContain('--bm-mobile-nav-space');
    expect(css).toContain('--bm-mobile-content-bottom');
    expect(layout).toContain('pb-[var(--bm-mobile-content-bottom)]');
    expect(sidebar).toMatch(/minHeight:\s+'var\(--bm-mobile-nav-height\)'/);
  });

  it('keeps the comanda inside the usable mobile viewport', () => {
    const css = read('app/globals.css');
    const comanda = read('app/(app)/comanda/page.tsx');

    expect(comanda).toContain('bm-comanda-shell');
    expect(comanda).not.toContain('-mt-6 -mb-24');
    expect(css).toContain('.bm-comanda-shell');
    // A folga do topo deixou de ser 1.5rem fixo e passou a reservar a safe
    // area da status bar; a altura da comanda acompanha a mesma variavel.
    expect(css).toContain('100dvh - var(--bm-mobile-nav-space) - var(--bm-mobile-content-top)');
  });

  it('keeps dense mobile controls reachable without overlapping', () => {
    expect(read('app/globals.css')).toContain('.bm-mobile-actions');
    // Padrão 2026-12: a linha 2 do cabeçalho (CabecalhoTela) quebra linha sozinha; na Agenda o
    // Exportar vai para o topo, ao lado do olho, para caber no celular.
    const agenda = read('app/(app)/agenda/page.tsx');
    expect(agenda).toContain('<CabecalhoTela');
    expect(agenda).toContain('acoesTopo=');
    // Comissões: números empilhados e "Pagar R$ X" largo, abaixo do nome (nada espremido na linha).
    expect(read('app/(app)/comissoes/CartaoComissao.tsx')).toContain('className="cms-pe"');
    const com = read('app/comissoes.css');
    const celular = com.slice(com.indexOf('@media (max-width: 767px)'));
    expect(celular).toMatch(/\.cms-pe \{[^}]*flex-direction: column-reverse;[^}]*align-items: stretch;/);
  });

  it('provides reusable mobile header and stock action layout hooks', () => {
    const css = read('app/globals.css');

    expect(css).toContain('.bm-mobile-page-header');
    expect(css).toContain('.bm-mobile-stock-actions');
  });

  it('declara viewport-fit=cover para env(safe-area-inset-*) funcionar no PWA iOS', () => {
    const layout = read('app/layout.tsx');

    expect(layout).toMatch(/export const viewport/);
    expect(layout).toContain("viewportFit: 'cover'");
  });

  it('Produtos do Estoque e lista: sem tabela com rolagem lateral no celular', () => {
    const pagina  = read('app/(app)/estoque/page.tsx');
    const loading = read('app/(app)/estoque/loading.tsx');

    for (const src of [pagina, loading]) {
      expect(src).not.toContain('overflow-x-auto');
      expect(src).not.toContain('<table');
    }
    // Na tela estreita, Entrada, Saida e Historico ficam na ficha do produto.
    expect(read('app/(app)/estoque/ProdutoModal.tsx')).toMatch(/onMovimentar\([\s\S]*onHistorico\(/);
  });

  it('usa a variante de modal escopada ao mobile no painel Detalhes da Agenda (evita travar scroll do desktop)', () => {
    const css = read('app/globals.css');
    const agenda = read('app/(app)/agenda/page.tsx');

    expect(css).toContain('.bm-modal-mobile');
    expect(css).toMatch(/max-width:\s*1023px[\s\S]{0,80}html:has\(\.bm-modal-mobile\)/);
    expect(agenda).toContain('bm-modal-mobile');
    expect(agenda).not.toMatch(/className="md:hidden bm-modal fixed/);
  });

  it('declara overflow-y-visible ao lado de overflow-x-hidden no <main> (evita virar scroll container e quebrar modais fixed no iOS)', () => {
    const layout = read('components/AppLayout.tsx');

    // Por spec, overflow-x:hidden sozinho (sem overflow-y declarado) faz o
    // overflow-y computado virar "auto" em vez de "visible" — transformando o
    // <main> num scroll container real. No iOS Safari, um scroll container
    // aninhado entre <body> e um modal position:fixed (os modais deste app não
    // usam portal) quebra o fixed: o modal passa a se mover com o toque em vez
    // de ficar preso à tela. overflow-y-visible explícito neutraliza a regra.
    expect(layout).toMatch(/overflow-x-hidden overflow-y-visible/);
  });

  it('Início/Fim do bloqueio de agenda usam flex com w-28 fixo e min-w-0 (não estouram o modal no iOS)', () => {
    const agenda = read('app/(app)/agenda/page.tsx');

    // input[type=time] nativo do iOS Safari em pt-BR não cabia nunca nos ~166px
    // de uma coluna de grid-cols-2 dentro do modal max-w-sm; sem min-w-0 no item,
    // a coluna se recusava a encolher abaixo do conteúdo e os dois campos passavam
    // da largura do modal, sobrepondo um no outro. Agora é um flex row com cada
    // campo em w-28 (largura fixa) + min-w-0, alinhados à esquerda.
    expect(agenda).toMatch(
      /flex gap-3 min-w-0">\s*<div className="w-28 min-w-0">\s*<label className=\{labelCls\}>Início<\/label>\s*<input type="time"[^]*?<div className="w-28 min-w-0">\s*<label className=\{labelCls\}>Fim<\/label>\s*<input type="time"/,
    );
  });
});
