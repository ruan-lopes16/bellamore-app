import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Bug: estoque_movimentos tinha RLS sem policy de SELECT — entradas/saídas gravavam, mas o
// histórico (web, app e Relatórios) vinha sempre vazio. A 106 cria a leitura para membros.
const sql = readFileSync(resolve(__dirname, '../../../supabase/migrations/106_estoque_movimentos_leitura.sql'), 'utf8');

describe('106 — leitura das movimentações de estoque', () => {
  it('cria policy de SELECT para membros da empresa (mesma regra de produtos)', () => {
    expect(sql).toMatch(/create policy "estoque_movimentos: membro ve" on public\.estoque_movimentos\s+for select\s+using \(empresa_id in \(select minha_empresas\(\)\)\)/);
  });
  it('é idempotente e não mexe na escrita', () => {
    expect(sql).toContain('drop policy if exists "estoque_movimentos: membro ve"');
    expect(sql).not.toMatch(/for (insert|update|delete|all)/i);
  });
});
