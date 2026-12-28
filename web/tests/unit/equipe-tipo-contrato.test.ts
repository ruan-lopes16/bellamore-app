import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const equipe = ['page', 'ConvidarGaveta', 'PessoaGaveta']
  .map(f => readFileSync(join(process.cwd(), 'app', '(app)', 'equipe', `${f}.tsx`), 'utf8')).join('\n');
const api    = readFileSync(join(process.cwd(), 'app', 'api', 'profissionais', 'route.ts'), 'utf8');

describe('equipe: tipo de contrato', () => {
  it('modal tem o select com pj e clt', () => {
    expect(equipe).toContain("rotuloContrato('pj')");
    expect(equipe).toMatch(/value="clt"/);
  });
  it('select da listagem traz tipo_contrato', () => {
    expect(equipe).toMatch(/tipo_contrato/);
  });
  it('API PATCH valida e grava tipo_contrato (montarPatchVinculo de shared)', () => {
    expect(api).toContain('montarPatchVinculo(');
    expect(api).toContain('.update(vinculo.patch)');
  });
});
