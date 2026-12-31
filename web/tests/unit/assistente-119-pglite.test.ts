// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/** Migrations 119 e 120 com o tem_permissao real da 083, em PGlite (nada de banco real). */
const migr = (n: string) => readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', n), 'utf8');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), E2 = id(2), DONA = id(10), GEST = id(11), PROF = id(12), EX = id(13), DONA2 = id(14);
let db: PGlite;

/** O que a rota pergunta ao banco, como `user` (null = sem login). */
async function pode(user: string | null, empresa = E, chave = 'assistente.usar') {
  await db.exec(`select set_config('app.uid', '${user ?? ''}', false)`);
  return (await db.query<{ ok: boolean }>(`select tem_permissao('${empresa}', '${chave}') ok`)).rows[0].ok;
}
const excecao = (user: string, permitido: boolean, chave = 'assistente.usar') =>
  db.exec(`insert into permissoes_membro (empresa_id, user_id, chave, permitido) values ('${E}', '${user}', '${chave}', ${permitido})`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create type perfil_role as enum ('owner', 'gestor', 'profissional');
    create table auth.users (id uuid primary key);
    create table users (id uuid primary key, nome text);
    create table empresas (id uuid primary key, owner_id uuid);
    create table empresa_membros (id uuid primary key default gen_random_uuid(), empresa_id uuid, user_id uuid, role perfil_role, ativo boolean default true);
    grant usage on schema auth to authenticated, anon;
    alter default privileges in schema public grant all on tables to authenticated, anon;
    create function minha_empresas() returns setof uuid language sql stable security definer as $$
      select empresa_id from public.empresa_membros where user_id = auth.uid() and ativo $$;
  `);
  const s083 = migr('083_permissoes_configuraveis.sql').replace(/uuid_generate_v4/g, 'gen_random_uuid');
  await db.exec(s083.slice(s083.indexOf('create or replace function public.permissoes_chaves'), s083.indexOf('-- ── 4. minhas_permissoes')));
  const s116 = migr('119_assistente_permissao.sql');
  await db.exec(s116);
  await db.exec(s116); // idempotente
  const s120 = migr('120_assistente_faturamento_equipe.sql');
  await db.exec(s120);
  await db.exec(s120);
  const pessoas = [DONA, GEST, PROF, EX, DONA2].map(u => `('${u}')`).join(',');
  await db.exec(`
    insert into auth.users values ${pessoas}; insert into users (id) values ${pessoas};
    insert into empresas values ('${E}', '${DONA}'), ('${E2}', '${DONA2}');
    insert into empresa_membros (empresa_id, user_id, role, ativo) values
      ('${E}', '${DONA}', 'owner', true), ('${E}', '${GEST}', 'gestor', true), ('${E}', '${PROF}', 'profissional', true),
      ('${E}', '${EX}', 'gestor', false), ('${E2}', '${DONA2}', 'owner', true);
  `);
}, 60_000);

describe('119 — quem pode usar o Assistente', () => {
  it('dona e gestora sim; profissional, desativada, outra empresa e sem login não', async () => {
    expect([await pode(DONA), await pode(GEST)]).toEqual([true, true]);
    for (const u of [PROF, EX, DONA2, null]) expect(await pode(u), String(u)).toBe(false);
    expect(await pode(DONA2, E2)).toBe(true);
  });

  it('exceção da pessoa vale nos dois sentidos', async () => {
    await excecao(PROF, true);
    await excecao(GEST, false);
    expect([await pode(PROF), await pode(GEST)]).toEqual([true, false]);
  });
});

describe('120 — faturamento da equipe no Assistente', () => {
  const CHAVE = 'assistente.faturamento_equipe';
  it('só a dona tem; a gestora precisa ser liberada', async () => {
    expect(await pode(DONA, E, CHAVE)).toBe(true);
    for (const u of [GEST, PROF, EX, DONA2, null]) expect(await pode(u, E, CHAVE), String(u)).toBe(false);
    await excecao(GEST, true, CHAVE);
    expect([await pode(GEST, E, CHAVE), await pode(PROF, E, CHAVE)]).toEqual([true, false]);
  });
  it('as outras permissões da gestora continuam como na 119', async () => {
    const { rows } = await db.query<{ c: string }>(`select c from unnest(permissoes_chaves()) c where not permissao_padrao('gestor', c) order by c`);
    expect(rows.map(r => r.c)).toEqual([CHAVE, 'clientes.excluir', 'equipe.ver_acessos']);
  });
});
