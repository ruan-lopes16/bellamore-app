import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Reabertura com ajustes (110): web e app com as mesmas peças (varredura do código das telas). */
const raiz = join(process.cwd(), '..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

describe('reabrir comanda — telas', () => {
  const web = ler('web/app/(app)/comanda/page.tsx');
  it('web: simula, mostra o resumo, troca dia e hora e mostra o histórico', () => {
    expect(web).toMatch(/simularEdicaoComanda\(/);
    expect(web).toMatch(/<ResumoAlteracaoDialog/);
    expect(web).toMatch(/<HistoricoAlteracoes/);
    expect(web).toMatch(/ROTULO_DIA_HORA/);
    expect(web).toMatch(/datas: datasAlteradas/);
    expect(web).toMatch(/Fechada em/);
    expect(web).not.toMatch(/comanda-reabrir/);
  });

  const app = ler('mobile/app/(empresa)/nova-comanda.tsx');
  it('app: as mesmas peças do web', () => {
    expect(app).toMatch(/simularEdicaoComanda\(/);
    expect(app).toMatch(/<ResumoAlteracaoModal/);
    expect(app).toMatch(/<HistoricoAlteracoes/);
    expect(app).toMatch(/ROTULO_DIA_HORA/);
    expect(app).toMatch(/datas: datasAlteradas/);
    expect(app).toMatch(/Fechada em/);
    expect(app).not.toMatch(/comanda-reabrir/);
  });
});
