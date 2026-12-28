// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/** Migration 113 com o tem_permissao real da 083, em PGlite (nada de banco real). */
const migr = (n: string) => readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', n), 'utf8');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), E2 = id(2), DONA = id(10), GEST = id(11), P1 = id(12), P2 = id(13), EX = id(14), DONA2 = id(15);
const AG1 = id(20), AG2 = id(21), AGEX = id(22);
let db: PGlite;

/** Roda `sql` como `user` (null = sem login); recusa de RLS ou de permissão vira 'negado'. */
async function como(user: string | null, sql: string): Promise<Record<string, unknown>[] | 'negado'> {
  await db.exec(`reset role; select set_config('app.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try { return (await db.query<Record<string, unknown>>(sql)).rows; }
  catch (e) { if (/row-level security|permission denied|não tem permissão/.test((e as Error).message)) return 'negado'; throw e; }
  finally { await db.exec('reset role'); }
}
const login = (u: string, em: string) => db.exec(`update auth.users set last_sign_in_at = '${em}' where id = '${u}'`);
const acessos = (u: string | null, emp = E) => como(u, `select * from listar_ultimos_acessos('${emp}')`);
const ligar = (alvo: string, chave: string, v = true) =>
  db.exec(`insert into permissoes_membro (empresa_id, user_id, chave, permitido) values ('${E}', '${alvo}', '${chave}', ${v})`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create type perfil_role as enum ('owner', 'gestor', 'profissional');
    create table auth.users (id uuid primary key, email text, last_sign_in_at timestamptz);
    create table users (id uuid primary key references auth.users(id) on delete cascade, nome text not null);
    create table empresas (id uuid primary key, owner_id uuid);
    create table empresa_membros (id uuid primary key default gen_random_uuid(), empresa_id uuid, user_id uuid, role perfil_role, ativo boolean default true);
    create table agendamentos (id uuid primary key, empresa_id uuid, profissional_id uuid, cliente_id uuid);
    create table comissoes (id uuid primary key default gen_random_uuid(), empresa_id uuid, profissional_id uuid);
    create table vendas (id uuid primary key default gen_random_uuid(), empresa_id uuid);
    create table venda_itens (id uuid primary key default gen_random_uuid(), empresa_id uuid);
    create table financeiro_ajustes_mensais (id uuid primary key default gen_random_uuid(), empresa_id uuid);
    create table taxas_reserva (id uuid primary key default gen_random_uuid(), empresa_id uuid, agendamento_id uuid);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    ${['agendamentos', 'comissoes', 'vendas', 'venda_itens', 'financeiro_ajustes_mensais', 'taxas_reserva', 'storage.objects']
      .map(t => `alter table ${t} enable row level security;`).join('\n')}
    create policy "logos: público lê" on storage.objects for select using (bucket_id = 'logos');
    create policy "logos: autenticado deleta" on storage.objects for delete using (bucket_id = 'logos');
    grant usage on schema auth, storage to authenticated, anon;
    alter default privileges in schema public grant all on tables to authenticated, anon;
    grant all on all tables in schema public, storage to authenticated, anon;
    create function minha_empresas() returns setof uuid language sql stable security definer as $$
      select empresa_id from public.empresa_membros where user_id = auth.uid() and ativo
      union select id from public.empresas where owner_id = auth.uid() $$;
  `);
  // Catálogo, tabelas de permissão, tem_permissao e eh_dona_da_empresa reais.
  const s083 = migr('083_permissoes_configuraveis.sql').replace(/uuid_generate_v4/g, 'gen_random_uuid');
  await db.exec(s083.slice(s083.indexOf('create or replace function public.permissoes_chaves'), s083.indexOf('-- ── 4. minhas_permissoes')));
  const s113 = migr('113_trava_acesso_e_ultimos_logins.sql');
  await db.exec(s113);
  await db.exec(s113); // idempotente
  await db.exec(`
    insert into auth.users (id) values ${[DONA, GEST, P1, P2, EX, DONA2].map(u => `('${u}')`).join(',')};
    insert into users values ('${DONA}','Dona'),('${GEST}','Gestora'),('${P1}','Ana'),('${P2}','Bia'),('${EX}','Ex'),('${DONA2}','Outra');
    insert into empresas values ('${E}','${DONA}'),('${E2}','${DONA2}');
    insert into empresa_membros (empresa_id, user_id, role, ativo) values
      ('${E}','${DONA}','owner',true),('${E}','${GEST}','gestor',true),('${E}','${P1}','profissional',true),
      ('${E}','${P2}','profissional',true),('${E}','${EX}','profissional',false),('${E2}','${DONA2}','owner',true);
    insert into agendamentos values ('${AG1}','${E}','${P1}',null),('${AG2}','${E}','${P2}',null),('${AGEX}','${E}','${EX}',null);
    insert into comissoes (empresa_id, profissional_id) values ('${E}','${P1}'),('${E}','${EX}');
    insert into financeiro_ajustes_mensais (empresa_id) values ('${E}');
  `);
}, 60_000);

beforeEach(async () => {
  await db.exec(`reset role; delete from acessos_login; delete from permissoes_membro; delete from vendas; delete from venda_itens;
    delete from taxas_reserva; delete from storage.objects; update auth.users set last_sign_in_at = null;`);
});

describe('113 — últimos acessos', () => {
  it('mostra os 5 logins mais recentes, o mais novo primeiro, repetindo a mesma pessoa', async () => {
    const quem = [P1, GEST, P1, DONA, P2, P1, GEST];
    for (const [i, u] of quem.entries()) await login(u, `2026-12-20 1${i}:00+00`);
    const r = await acessos(DONA) as Record<string, unknown>[];
    expect(r.map(l => l.nome)).toEqual(['Gestora', 'Ana', 'Bia', 'Dona', 'Ana']);
    expect(r.map(l => l.papel)).toEqual(['gestor', 'profissional', 'profissional', 'owner', 'profissional']);
  });
  it('gestora só vê com a permissão extra; profissional e sem login nunca por padrão', async () => {
    await login(P1, '2026-12-20 10:00+00');
    expect(await acessos(GEST)).toBe('negado');
    expect(await acessos(P1)).toBe('negado');
    expect(await acessos(null)).toBe('negado');
    await ligar(GEST, 'equipe.ver_acessos');
    expect(await acessos(GEST)).toHaveLength(1);
  });
  it('não mistura empresas e marca quem foi desativada', async () => {
    await login(EX, '2026-12-20 10:00+00'); await login(DONA2, '2026-12-20 11:00+00');
    const r = await acessos(DONA) as Record<string, unknown>[];
    expect(r.map(l => [l.nome, l.ativo])).toEqual([['Ex', false]]);
    expect(await acessos(DONA2, E2)).toHaveLength(1);
    expect(await acessos(DONA2, E)).toBe('negado');
  });
  it('mudar outro dado da conta não conta; tabela fechada para leitura e escrita direta', async () => {
    await db.exec(`update auth.users set email = 'x' where id = '${P1}'`);
    expect((await db.query('select 1 from acessos_login')).rows).toHaveLength(0);
    expect(await como(DONA, 'select * from acessos_login')).toBe('negado');
    expect(await como(DONA, `insert into acessos_login (user_id) values ('${P1}')`)).toBe('negado');
  });
  it('falha ao registrar não impede o login; acessos com mais de 90 dias saem', async () => {
    await db.exec(`insert into auth.users (id) values ('${id(99)}') on conflict do nothing`); // sem public.users → FK falha
    await login(id(99), '2026-12-20 10:00+00');
    expect((await db.query<{ ok: boolean }>(`select last_sign_in_at is not null ok from auth.users where id = '${id(99)}'`)).rows[0].ok).toBe(true);
    await db.exec(`insert into acessos_login (user_id, entrou_em) values ('${P1}', now() - interval '91 days')`);
    await db.exec(`update auth.users set last_sign_in_at = now() where id = '${P1}'`);
    expect((await db.query('select 1 from acessos_login')).rows).toHaveLength(1);
  });
});

describe('113 — trava no banco', () => {
  it('desativada não lê mais a própria agenda nem comissão; as ativas seguem iguais', async () => {
    for (const t of ['agendamentos', 'comissoes']) expect(await como(EX, `select id from ${t}`)).toEqual([]);
    expect(await como(P1, 'select id from agendamentos')).toEqual([{ id: AG1 }]);
    expect(await como(GEST, 'select id from agendamentos')).toHaveLength(3);
    expect(await como(P1, 'select id from comissoes')).toHaveLength(1);
    expect(await como(null, 'select id from agendamentos')).toEqual([]);
  });
  it.each(['vendas', 'venda_itens'])('%s: grava com qualquer permissão de venda, recusa sem nenhuma', async (t) => {
    const ins = `insert into ${t} (empresa_id) values ('${E}')`;
    expect(await como(P1, ins)).toEqual([]); // comanda.fechar e pacotes.vender por padrão
    await ligar(P1, 'comanda.fechar', false);
    expect(await como(P1, ins)).toEqual([]);
    await ligar(P1, 'pacotes.vender', false);
    expect(await como(P1, ins)).toBe('negado');
    await ligar(P1, 'vendas.acessar');
    expect(await como(P1, ins)).toEqual([]);
    expect(await como(EX, ins)).toBe('negado');
    expect(await como(null, ins)).toBe('negado');
    expect(await como(DONA2, ins)).toBe('negado');
  });
  it('fechamentos mensais só com permissão de Financeiro', async () => {
    const q = 'select id from financeiro_ajustes_mensais';
    expect(await como(P1, q)).toEqual([]);
    expect(await como(GEST, q)).toHaveLength(1);
    expect(await como(DONA, q)).toHaveLength(1);
  });
  it('taxa de reserva: no próprio atendimento, ou com agenda.gerenciar_outras', async () => {
    const ins = (ag: string, e = E) => `insert into taxas_reserva (empresa_id, agendamento_id) values ('${e}', '${ag}')`;
    expect(await como(P1, ins(AG1))).toEqual([]);
    expect(await como(P1, ins(AG2))).toBe('negado');
    expect(await como(GEST, ins(AG2))).toEqual([]);
    expect(await como(DONA2, ins(AG2, E2))).toBe('negado');
  });
  it('logo: só a dona da própria empresa envia e apaga', async () => {
    const nome = `empresa_${E}_1.png`;
    const ins = (n: string) => `insert into storage.objects (bucket_id, name) values ('logos', '${n}')`;
    expect(await como(DONA, ins(nome))).toEqual([]);
    for (const u of [DONA2, GEST, null]) expect(await como(u, ins(nome))).toBe('negado');
    expect(await como(DONA, ins('qualquer.png'))).toBe('negado');
    expect(await como(DONA2, `delete from storage.objects where name = '${nome}' returning id`)).toEqual([]);
    expect(await como(DONA, `delete from storage.objects where name = '${nome}' returning id`)).toHaveLength(1);
  });
});
