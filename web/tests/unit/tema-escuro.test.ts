/**
 * Modo escuro do web: contraste da paleta (`.dark` em app/globals.css), das misturas de lib/cores.ts
 * e o símbolo do PIX. O contraste do app do celular está em contraste.test.ts.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { razaoContraste } from '@shared/contraste';
import { ALL_CATEGORIAS, CATEGORIA_COR, CATEGORIA_PALETA } from '@shared/categorias';
import { CORES_ICONE } from '@shared/icone-produto';
import { fundoNoTema, pontoNoTema, tintaNoTema } from '@/lib/cores';

const RAIZ = path.resolve(__dirname, '../..');
const css = readFileSync(path.join(RAIZ, 'app/globals.css'), 'utf8').replaceAll('\r\n', '\n');

/** Tokens `--color-*` de um bloco do globals.css. */
function tokens(abre: RegExp): Record<string, string> {
  const inicio = css.search(abre);
  expect(inicio, `bloco ${abre}`).toBeGreaterThanOrEqual(0);
  const bloco = css.slice(inicio, css.indexOf('\n}', inicio));
  return Object.fromEntries([...bloco.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(m => [m[1], m[2]]));
}
const E = tokens(/^\.dark \{/m);
const C = tokens(/^@theme/m);

const canais = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** O mesmo que `color-mix(in srgb, a pct%, b)`. */
const mistura = (a: string, pct: number, b: string) => {
  const [x, y] = [canais(a), canais(b)];
  return '#' + x.map((v, i) => Math.round((v * pct + y[i] * (100 - pct)) / 100).toString(16).padStart(2, '0')).join('');
};
/** Percentual que a função usa para misturar a cor no escuro (o de dentro). */
const pct = (f: (cor: string) => string) => Number(/#123456 (\d+)%/.exec(f('#123456'))![1]);

describe('paleta do modo escuro', () => {
  const paineis = ['bg', 'bg2', 'surface', 'surface2'];

  it.each(['ink', 'ink2', 'ink3', 'ink4', 'primary', 'accent', 'rose', 'red', 'green', 'amber', 'gold'])(
    'texto %s é legível em todos os fundos', cor => {
      for (const f of paineis) expect(razaoContraste(E[cor], E[f]), `${cor} em ${f}`).toBeGreaterThanOrEqual(4.5);
    });

  it.each(['rose', 'red', 'green', 'amber', 'primary', 'accent'])('%s é legível sobre o próprio fundo suave', cor => {
    expect(razaoContraste(E[cor], E[`${cor}-soft`])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['primary', 'primary-700', 'accent', 'rose', 'red', 'green', 'amber', 'gold'])(
    'texto sobre a cor cheia %s é legível', cor => {
      expect(razaoContraste(E['on-solid'], E[cor])).toBeGreaterThanOrEqual(4.5);
    });

  it('menu lateral: itens, títulos, item ativo e contador do item ativo', () => {
    for (const cor of ['rail-ink', 'rail-muted']) expect(razaoContraste(E[cor], E.rail), cor).toBeGreaterThanOrEqual(4.5);
    expect(razaoContraste(E['rail-on-ink'], E['rail-on'])).toBeGreaterThanOrEqual(4.5);
    expect(razaoContraste('#FFFFFF', E['rail-on-ink'])).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/is-active \.bm-rail-contador \{[^}]*color: #FFFFFF/);
  });

  it('as camadas sobem de claridade: fundo, painel, painel de destaque', () => {
    const luz = ['bg', 'bg2', 'surface', 'surface2'].map(t => razaoContraste(E[t], '#000000'));
    expect(luz).toEqual([...luz].sort((a, b) => a - b));
    expect(new Set(luz).size).toBe(luz.length);
  });

  it('nomes repetidos (ink/text, rose/red) têm o mesmo valor', () => {
    expect([E.text, E['text-2'], E['text-3'], E['text-4']]).toEqual([E.ink, E.ink2, E.ink3, E.ink4]);
    expect([E.red, E['red-soft']]).toEqual([E.rose, E['rose-soft']]);
  });

  it('no claro, o texto sobre cor cheia continua branco', () => {
    expect(C['on-solid']).toBe('#FFFFFF');
  });
});

describe('cores cadastradas no escuro (lib/cores)', () => {
  const cores = [...new Set([
    ...ALL_CATEGORIAS.map(k => CATEGORIA_COR[k]),
    ...CATEGORIA_PALETA.map(p => p.cor),
    ...CORES_ICONE.map(c => c.cor),
  ])];

  it.each(cores)('%s: traço, fundo e ponto se destacam', cor => {
    const fundo = mistura(cor, pct(c => fundoNoTema(c, '#FFFFFF')), E.surface);
    const tinta = mistura(cor, pct(tintaNoTema), '#FFFFFF');
    const ponto = mistura(cor, pct(pontoNoTema), '#FFFFFF');
    expect(razaoContraste(tinta, fundo), 'traço no fundo suave').toBeGreaterThanOrEqual(4.5);
    expect(razaoContraste(tinta, E.surface), 'traço no painel').toBeGreaterThanOrEqual(4.5);
    expect(razaoContraste(ponto, E.surface), 'ponto no painel').toBeGreaterThanOrEqual(3);
  });

  it('no claro vale a cor exata do cadastro (mistura de 0%)', () => {
    expect(css).toMatch(/:root \{[^}]*--bm-escuro: 0%/);
    expect(css).toMatch(/\.dark \{[^}]*--bm-escuro: 100%/);
    expect(fundoNoTema('#123456', '#ABCDEF')).toMatch(/var\(--bm-escuro\), #ABCDEF\)$/);
    expect(tintaNoTema('#123456')).toMatch(/var\(--bm-escuro\), #123456\)$/);
    expect(pontoNoTema('#123456')).toMatch(/var\(--bm-escuro\), #123456\)$/);
  });
});

describe('telas', () => {
  const arquivos = (dir: string): string[] => readdirSync(dir).flatMap(n => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? arquivos(p) : p.endsWith('.tsx') ? [p] : [];
  });
  const telas = ['app', 'components'].flatMap(d => arquivos(path.join(RAIZ, d)))
    .map(p => ({ nome: path.relative(RAIZ, p).replaceAll('\\', '/'), codigo: readFileSync(p, 'utf8') }));

  it('PIX usa o símbolo oficial, nunca o raio', () => {
    expect(telas.filter(t => /\bZap\b/.test(t.codigo)).map(t => t.nome)).toEqual([]);
    // Linhas que ligam o PIX a um ícone: `{ id: 'pix', …, icon: X }` ou `pix: { …, icon: X }`.
    const linhas = telas.flatMap(t => t.codigo.split('\n')
      .filter(l => /(['"]pix['"]|\bpix:)/.test(l) && /\b(icon|Icon|icone):/.test(l)).map(l => ({ nome: t.nome, l })));
    // As formas de pagamento ficam numa lista só, usada por Comanda, Vendas, Pacotes e Financeiro.
    linhas.push(...readFileSync(path.resolve(__dirname, '../../lib/formas-pagamento.ts'), 'utf8').split('\n')
      .filter(l => /'pix'/.test(l) && /\bicon:/.test(l)).map(l => ({ nome: 'formas-pagamento.ts', l })));
    expect(linhas.map(x => x.nome)).toContain('formas-pagamento.ts');
    for (const { nome, l } of linhas) expect(l, nome).toContain('IconePix');
  });

  it('texto sobre cor do tema usa on-solid: branco fixo some nas cores claras do escuro', () => {
    const erradas = telas.flatMap(t => t.codigo.split('\n')
      .filter(l => /\btext-white\b/.test(l) && /\bbg-(primary|accent|rose|red|green|amber|gold)\b(?!-soft)/.test(l))
      .map(l => `${t.nome}: ${l.trim().slice(0, 90)}`));
    expect(erradas).toEqual([]);
  });
});
