import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const raiz = join(__dirname, '..', '..', '..', '..');

/** O código de uma tela dividida em vários arquivos, com a page.tsx primeiro. */
export function fonteDaTela(pasta: string): string {
  const nomes = readdirSync(join(raiz, pasta)).filter(n => /\.tsx?$/.test(n));
  nomes.sort((a, b) => Number(b === 'page.tsx') - Number(a === 'page.tsx') || a.localeCompare(b));
  return nomes.map(n => readFileSync(join(raiz, pasta, n), 'utf8')).join('\n');
}

export const PASTA_CONFIGURACOES = 'web/app/(app)/configuracoes';
export const telaConfiguracoes = () => fonteDaTela(PASTA_CONFIGURACOES);
