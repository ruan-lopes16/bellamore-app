// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec('create table public.agendamentos (id int primary key, data_hora_inicio timestamptz, lembrete_30min_em timestamptz)');
  await db.exec(readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', '115_rearmar_lembrete_atendimento.sql'), 'utf8'));
});
afterAll(async () => { await db?.close(); });

describe('Lembrete ao reagendar', () => {
  it('preserva a marcação em edição sem mudança e limpa ao mudar o início', async () => {
    await db.exec("insert into agendamentos values (1, '2026-12-28 12:00Z', '2026-12-28 11:30Z')");
    await db.exec("update agendamentos set data_hora_inicio = '2026-12-28 12:00Z' where id = 1");
    expect((await db.query('select lembrete_30min_em is null as vazio from agendamentos')).rows).toEqual([{ vazio: false }]);
    await db.exec("update agendamentos set data_hora_inicio = '2026-12-28 14:00Z' where id = 1");
    expect((await db.query('select lembrete_30min_em is null as vazio from agendamentos')).rows).toEqual([{ vazio: true }]);
  });
});
