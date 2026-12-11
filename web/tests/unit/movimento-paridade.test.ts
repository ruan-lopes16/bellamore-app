import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { DURACAO, CURVA, DESLOCAMENTO, atrasoLista, limitarAtraso, sentidoTroca, curvaCss } from '@shared/movimento';

const raiz = resolve(__dirname, '../../..');
const ler = (f: string) => readFileSync(resolve(raiz, f), 'utf8');
const css = ler('web/app/globals.css');

/** Valor de uma variável CSS declarada no :root do globals.css. */
function varCss(nome: string): string {
  const m = css.match(new RegExp(`${nome}:\\s*([^;]+);`));
  if (!m) throw new Error(`variável ${nome} não encontrada`);
  return m[1].trim();
}

describe('Movimento — web e app pelos mesmos números (shared/movimento.ts)', () => {
  it('durações do CSS iguais às de shared', () => {
    expect(varCss('--bm-dur-resposta')).toBe(`${DURACAO.resposta}ms`);
    expect(varCss('--bm-dur-estado')).toBe(`${DURACAO.estado}ms`);
    expect(varCss('--bm-dur-tela')).toBe(`${DURACAO.tela}ms`);
    expect(varCss('--bm-dur-gaveta')).toBe(`${DURACAO.gaveta}ms`);
    expect(varCss('--bm-dur-saida')).toBe(`${DURACAO.saida}ms`);
    expect(varCss('--bm-dur-check')).toBe(`${DURACAO.check}ms`);
  });

  it('curvas do CSS iguais às de shared, e nenhuma passa do alvo', () => {
    expect(varCss('--bm-curva-chegada')).toBe(curvaCss(CURVA.chegada));
    expect(varCss('--bm-curva-gaveta')).toBe(curvaCss(CURVA.gaveta));
    expect(varCss('--bm-curva-saida')).toBe(curvaCss(CURVA.saida));
    for (const c of Object.values(CURVA)) {
      expect(c[1]).toBeLessThanOrEqual(1);
      expect(c[3]).toBeLessThanOrEqual(1);
      expect(c[1]).toBeGreaterThanOrEqual(0);
    }
  });

  it('deslocamento e saídas mais rápidas que entradas', () => {
    expect(varCss('--bm-desloc')).toBe(`${DESLOCAMENTO}px`);
    expect(DURACAO.saida).toBeLessThan(DURACAO.tela);
    expect(DURACAO.saida).toBeLessThan(DURACAO.gaveta);
  });

  it('o app lê os mesmos tempos de shared', () => {
    const app = ler('mobile/lib/movimento.ts');
    expect(app).toContain("from '@shared/movimento'");
  });
});

describe('Movimento — regras puras', () => {
  it('atraso da lista com teto de 180ms', () => {
    expect(atrasoLista(0)).toBe(0);
    expect(atrasoLista(1)).toBe(30);
    expect(atrasoLista(6)).toBe(180);
    expect(atrasoLista(40)).toBe(180);
    expect(atrasoLista(-2)).toBe(0);
    expect(atrasoLista(Number.NaN)).toBe(0);
    expect(limitarAtraso(360)).toBe(180);
    expect(limitarAtraso(60)).toBe(60);
  });

  it('sentido da troca segue a ordem do menu', () => {
    const ordem = ['/dashboard', '/agenda', '/comanda', '/clientes'];
    expect(sentidoTroca(ordem, '/dashboard', '/comanda')).toBe(1);
    expect(sentidoTroca(ordem, '/clientes', '/agenda')).toBe(-1);
    expect(sentidoTroca(ordem, '/clientes/123', '/clientes')).toBe(0);
    expect(sentidoTroca(ordem, null, '/agenda')).toBe(0);
    expect(sentidoTroca(ordem, '/agenda', '/fora-do-menu')).toBe(0);
  });
});

describe('Movimento — o que o dono recusou não volta (2026-12-07)', () => {
  it('sem números animados, cartão que inclina nem faísca no toque', () => {
    for (const f of ['web/components/CountUp.tsx', 'web/components/Tilt.tsx', 'web/components/ClickSpark.tsx',
      'mobile/components/TapSpark.tsx', 'mobile/components/TiltCard.tsx']) {
      expect(existsSync(resolve(raiz, f)), f).toBe(false);
    }
  });

  it('o pop não passa de 100% e não há brilho atrás do check', () => {
    expect(css).not.toMatch(/scale\(1\.1\)/);
    expect(css).not.toContain('bm-glow');
  });

  it('reduzir movimento zera o deslocamento sem apagar o esmaecer', () => {
    const bloco = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(bloco).toContain('--bm-move: 0');
    expect(bloco).not.toContain('animation: none !important');
  });

  it('olho de privacidade dissolve o valor (web) e não usa mais o rabisco trocado na hora', () => {
    const privacy = ler('web/components/privacy.tsx');
    expect(privacy).toContain('bm-secret');
    expect(privacy).not.toContain('SMEAR_STYLE');
  });
});
