import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

describe('safe area do topo no PWA', () => {
  it('define a folga do topo espelhando a que ja existe para a bottom nav', () => {
    const css = read('app/globals.css');

    // O projeto ja reservava env(safe-area-inset-bottom) para a bottom nav, mas
    // nunca reservou nada no topo — com viewport-fit=cover e status bar
    // translucida, o conteudo fica embaixo do relogio em todas as paginas.
    expect(css).toContain('--bm-mobile-content-top');
    expect(css).toMatch(/--bm-mobile-content-top:\s*calc\(var\(--bm-topo-seguro\)/);
  });

  it('aplica a folga no conteudo de todas as paginas autenticadas', () => {
    const layout = read('components/AppLayout.tsx');

    expect(layout).toContain('pt-[var(--bm-mobile-content-top)]');
    // py-6 setava o topo em 24px fixos e precisa sair, senao a ordem das
    // classes decide o vencedor e o resultado fica dependente do build.
    expect(layout).not.toContain('py-6');
  });
});

describe('degradê do iOS 26 no topo do app instalado', () => {
  it('não usa black-translucent e mantém a faixa opaca acima das gavetas em todas as telas', () => {
    const css = read('app/globals.css'), layout = read('app/layout.tsx');
    const faixa = css.match(/^\.bm-barra-status \{[^}]*\}/m)![0];
    expect(layout).toContain("statusBarStyle: 'default'");
    expect(layout).toContain('className="bm-barra-status"');
    expect(faixa).toContain('background-color: #2C1750');
    expect(faixa).not.toContain('pointer-events');
    expect(Number(faixa.match(/z-index: (\d+)/)![1])).toBeGreaterThan(1001);
    // Com menos de 10px o iOS ignora a faixa.
    expect(css).toContain('--bm-topo-seguro: max(env(safe-area-inset-top, 0px), 12px)');
  });
});

describe('regressao da comanda com a folga nova', () => {
  it('a altura da comanda acompanha a folga do topo em vez de um valor fixo', () => {
    const css = read('app/globals.css');

    // .bm-comanda-shell subtraia 1.5rem porque esse era o padding-top do <main>.
    // Com a safe area reservada, um valor fixo faz a comanda estourar para baixo
    // exatamente a altura da status bar.
    expect(css).toContain('100dvh - var(--bm-mobile-nav-space) - var(--bm-mobile-content-top)');
    expect(css).not.toContain('100dvh - var(--bm-mobile-nav-space) - 1.5rem');
  });
});

describe('gaveta "Mais" no elástico do iPhone', () => {
  it('não mostra o fundo ameixa abaixo do fim da lista', () => {
    const gaveta = read('components/Sidebar.tsx').split('aria-label="Mais opções"')[1].split('Topo na faixa ameixa')[0];

    expect(gaveta).toContain('overscroll-none');
    // Ameixa só na metade de cima (cantos e topo); embaixo, a cor da lista.
    expect(gaveta).toContain('linear-gradient(#2C1750 50%, var(--color-bg) 50%)');
    expect(gaveta).not.toContain("background: '#2C1750'");
  });
});
