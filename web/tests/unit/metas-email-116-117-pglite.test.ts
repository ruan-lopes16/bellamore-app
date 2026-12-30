// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/** Migrations 116 e 117 em PGlite (nada de banco real). As permissões são simuladas por papel. */
const migr = (n: string) => readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', n), 'utf8');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), E2 = id(2), DONA = id(10), GEST = id(11), PROF = id(12);
let db: PGlite;

async function como(user: string | null, sql: string): Promise<Record<string, unknown>[] | 'negado'> {
  await db.exec(`reset role; select set_config('app.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try { return (await db.query<Record<string, unknown>>(sql)).rows; }
  catch (e) { if ((e as { code?: string }).code === '42501') return 'negado'; throw e; }
  finally { await db.exec('reset role'); }
}
const salvar = (u: string | null, metas: object, emp = E) => como(u, `select salvar_metas_mensais('${emp}', '${JSON.stringify(metas)}')`);
const metas = async (u: string | null) => {
  const r = await como(u, `select to_char(mes, 'YYYY-MM') m, valor::float v from metas_mensais order by mes`);
  return r === 'negado' ? r : Object.fromEntries(r.map(x => [x.m, x.v]));
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create table auth.users (id uuid primary key, email text);
    create table empresas (id uuid primary key, owner_id uuid);
    create function uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create function eh_dona_da_empresa(e uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.empresas where id = e and owner_id = public.uid()) $$;
    create function tem_permissao(e uuid, c text) returns boolean language sql stable security definer as $$
      select public.eh_dona_da_empresa(e) or (e = '${E}' and c = 'financeiro.ver' and public.uid() = '${GEST}') $$;
    alter default privileges in schema public grant all on tables to authenticated, anon;
    insert into empresas values ('${E}', '${DONA}'), ('${E2}', '${id(99)}');
    insert into auth.users values ('${DONA}', 'Dona@Example.com');
  `);
  for (const n of ['116_metas_por_mes.sql', '117_email_cadastrado.sql']) { await db.exec(migr(n)); await db.exec(migr(n)); } // idempotentes
}, 60_000);

describe('116: metas por mês', () => {
  it('a dona grava, troca e tira; quem vê o Financeiro só lê', async () => {
    await salvar(DONA, { '2027-01': 45000, '2027-02': 30000 });
    await salvar(DONA, { '2027-01': 50000.5, '2027-02': null, '2027-03': 10 });
    expect(await metas(DONA)).toEqual({ '2027-01': 50000.5, '2027-03': 10 });
    expect(await metas(GEST)).toEqual({ '2027-01': 50000.5, '2027-03': 10 });
    expect(await metas(PROF)).toEqual({});
    expect(await metas(null)).toBe('negado');
  });
  it('mais ninguém grava, nem direto na tabela, nem em outra empresa', async () => {
    for (const u of [GEST, PROF, null]) expect(await salvar(u, { '2027-05': 1 })).toBe('negado');
    expect(await salvar(DONA, { '2027-05': 1 }, E2)).toBe('negado');
    expect(await como(GEST, `insert into metas_mensais (empresa_id, mes, valor) values ('${E}', '2027-05-01', 1)`)).toBe('negado');
  });
  it('é tudo ou nada: um valor inválido não grava os outros', async () => {
    await expect(salvar(DONA, { '2027-06': 100, '2027-07': 0 })).rejects.toThrow(/valor_positivo/);
    expect(await metas(DONA)).not.toHaveProperty('2027-06');
  });
});

describe('117: e-mail cadastrado', () => {
  const ip = (v: string) => db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"${v}"}', false)`);
  const existe = async (e: string) => ((await como(null, `select email_cadastrado('${e}') x`)) as { x: boolean }[])[0].x;
  it('sem login, responde sem ligar para maiúsculas e espaços', async () => {
    await ip('10.0.0.1');
    expect(await existe(' dona@example.COM ')).toBe(true);
    expect(await existe('outra@example.com')).toBe(false);
    expect(await existe('')).toBe(false);
  });
  it('limita por endereço: a 11ª consulta é recusada e outro endereço segue livre', async () => {
    await ip('10.0.0.2');
    for (let i = 0; i < 10; i++) await existe('x@example.com');
    await expect(existe('x@example.com')).rejects.toMatchObject({ code: 'PT429' });
    await ip('10.0.0.3');
    expect(await existe('x@example.com')).toBe(false);
  });
  it('ninguém lê a tabela de consultas, que não guarda o endereço em claro', async () => {
    expect(await como(DONA, 'select * from consultas_email')).toBe('negado');
    expect(await como(null, 'select * from consultas_email')).toBe('negado');
    expect((await db.query(`select 1 from consultas_email where origem like '10.%'`)).rows).toEqual([]);
  });
});
