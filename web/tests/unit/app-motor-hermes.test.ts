import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * O app do celular roda no Hermes, que não tem tudo o que o navegador tem. O TypeScript não acusa:
 * o erro só apareceria no aparelho, no meio do uso.
 */
const RAIZ = resolve(__dirname, '../../..');
const PASTAS = ['shared', 'mobile/app', 'mobile/components', 'mobile/hooks', 'mobile/lib', 'mobile/stores'];

function fontes(pasta: string): string[] {
  return readdirSync(join(RAIZ, pasta), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? fontes(`${pasta}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${pasta}/${e.name}`] : []);
}

const semComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const PROIBIDOS: [string, RegExp][] = [
  ['findLast / findLastIndex', /\.findLast(Index)?\(/],
  ['toSorted / toReversed / toSpliced', /\.to(Sorted|Reversed|Spliced)\(/],
  ['Object.groupBy / structuredClone', /\b(Object|Map)\.groupBy\(|\bstructuredClone\(/],
  ['classe Unicode em expressão regular', /\\p\{/],
];

describe('código que roda no app não usa o que o Hermes pode não ter', () => {
  const arquivos = PASTAS.flatMap(fontes).map(a => [a, semComentarios(readFileSync(join(RAIZ, a), 'utf8'))] as const);

  it.each(PROIBIDOS)('%s', (_nome, regra) => {
    expect(arquivos.length).toBeGreaterThan(100);
    expect(arquivos.filter(([, t]) => regra.test(t)).map(([a]) => a)).toEqual([]);
  });
});
