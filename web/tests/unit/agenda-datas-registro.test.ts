import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rotuloAgendadoEm, rotuloComandaFechadaEm } from '@shared/agenda';

describe('agenda — quando foi agendado e quando a comanda fechou', () => {
  it('rótulos em Brasília', () => {
    expect(rotuloAgendadoEm('2026-11-20T17:05:00Z')).toBe('Agendado em 20/11 às 14:05');
    expect(rotuloAgendadoEm(null)).toBeNull();
    expect(rotuloComandaFechadaEm('2026-11-28T21:42:00Z')).toBe('Comanda fechada em 28/11 às 18:42');
    expect(rotuloComandaFechadaEm(undefined)).toBeNull();
  });

  it('detalhe do atendimento no web e nas duas telas do app mostra os dois', () => {
    const raiz = join(process.cwd(), '..');
    for (const p of ['web/app/(app)/agenda/DetalheAtendimento.tsx', 'mobile/app/(empresa)/agendamento/[id].tsx',
      'mobile/app/(profissional)/agendamento/[id].tsx']) {
      const src = readFileSync(join(raiz, p), 'utf8');
      expect(src, p).toMatch(/rotuloAgendadoEm\(/);
      expect(src, p).toMatch(/rotuloComandaFechadaEm\(/);
    }
  });
});
