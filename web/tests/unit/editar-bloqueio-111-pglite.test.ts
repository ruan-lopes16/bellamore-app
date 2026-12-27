// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/** Migration 111 com as policies reais da 083 em agenda_bloqueios, em PGlite (nada de banco real). */
const migr = (n: string) => readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', n), 'utf8');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), DONA = id(10), P1 = id(11), P2 = id(12), PEND = id(20), APROV = id(21), DE_P2 = id(22);
let db: PGlite;

/** Linhas alteradas por `set` no bloqueio `alvo`, como `user`; erro de WITH CHECK vira 'negado'. */
async function editar(user: string, alvo: string, set: string): Promise<number | 'negado'> {
  await db.exec(`reset role; select set_config('app.uid', '${user}', false); set role authenticated;`);
  try { return (await db.query(`update agenda_bloqueios set ${set} where id = '${alvo}' returning id`)).rows.length; }
  catch (e) { if (/row-level security/.test((e as Error).message)) return 'negado'; throw e; }
  finally { await db.exec('reset role'); }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table empresas (id uuid primary key); create table users (id uuid primary key);
    insert into empresas values ('${E}'); insert into users values ('${DONA}'), ('${P1}'), ('${P2}');
    create function minha_empresas() returns setof uuid language sql stable as $$ select '${E}'::uuid $$;
    create function is_gestor_ou_owner(uuid) returns boolean language sql stable as $$ select auth.uid() = '${DONA}'::uuid $$;
    create function tem_permissao(uuid, text) returns boolean language sql stable as $$ select auth.uid() = '${DONA}'::uuid $$;
  `);
  await db.exec(migr('033_agenda_bloqueios.sql').replace(/ANY\(minha_empresas\(\)\)/g, 'ANY(array(select minha_empresas()))'));
  await db.exec(migr('068_agenda_bloqueios_tipos_motivo_aprovacao.sql'));
  const s083 = migr('083_permissoes_configuraveis.sql');
  await db.exec(s083.slice(s083.indexOf('drop policy if exists "bloqueios: aprovar"'), s083.indexOf('-- anamnese_fichas (080)')));
  await db.exec(migr('111_editar_pedido_bloqueio.sql'));
  await db.exec(migr('111_editar_pedido_bloqueio.sql'));
  await db.exec('grant usage on schema auth to authenticated; grant all on all tables in schema public to authenticated;');
}, 60_000);

beforeEach(async () => {
  await db.exec(`reset role; delete from agenda_bloqueios;
    insert into agenda_bloqueios (id, empresa_id, profissional_id, titulo, motivo, situacao, criado_por, data_inicio, data_fim) values
      ('${PEND}', '${E}', '${P1}', 'Viagem', 'outro', 'pendente', '${P1}', '2026-12-24 17:00+00', '2026-12-24 21:00+00'),
      ('${APROV}', '${E}', '${P1}', 'Folga', 'folga', 'aprovado', '${P1}', '2026-12-21 16:00+00', '2026-12-21 21:00+00'),
      ('${DE_P2}', '${E}', '${P2}', 'Folga', 'folga', 'pendente', '${P2}', '2026-12-21 16:00+00', '2026-12-21 21:00+00');`);
});

describe('111 — profissional edita o próprio pedido', () => {
  it('muda horário, motivo e detalhe do próprio pendente', async () => {
    expect(await editar(P1, PEND, `titulo = 'Curso', motivo = 'reuniao', data_fim = '2026-12-24 22:00+00'`)).toBe(1);
  });
  it('não mexe no aprovado nem no pedido de outra', async () => {
    expect(await editar(P1, APROV, `titulo = 'X'`)).toBe(0);
    expect(await editar(P1, DE_P2, `titulo = 'X'`)).toBe(0);
  });
  it.each([
    [`situacao = 'aprovado'`], [`profissional_id = '${P2}'`], [`escopo = 'geral', profissional_id = null`],
    [`criado_por = '${P2}'`], [`motivo = null`], [`revisado_por = '${P1}'`],
  ])('recusa %s', async (set) => { expect(await editar(P1, PEND, set)).toBe('negado'); });
  it('dona continua editando qualquer um, inclusive para geral', async () => {
    expect(await editar(DONA, APROV, `escopo = 'geral', profissional_id = null`)).toBe(1);
    expect(await editar(DONA, PEND, `profissional_id = '${P2}'`)).toBe(1);
  });
});
