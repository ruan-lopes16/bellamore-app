// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/** Migration 115 com o tem_permissao real da 083 e o trigger real de `empresas`, em PGlite (nada de banco real). */
const migr = (n: string) => readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', n), 'utf8');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), E2 = id(2), DONA = id(10), GEST = id(11), P1 = id(12), P2 = id(13), EX = id(14), DONA2 = id(15);
const C1 = id(20), C2 = id(21), CX = id(22);
const TINT = id(30), EXT = id(31), MANUT = id(32), SVX = id(33), LASH = id(34);
const CAT = id(40), CATX = id(41);
const AG = id(50);
let db: PGlite;

type Linha = Record<string, unknown>;
/** Roda `sql` como `user` (null = sem login). Recusa vira o texto do erro. */
async function como(user: string | null, sql: string): Promise<Linha[] | string> {
  await db.exec(`reset role; select set_config('app.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try { return (await db.query<Linha>(sql)).rows; }
  catch (e) { return (e as Error).message; }
  finally { await db.exec('reset role'); }
}
const permitir = (alvo: string, chave: string, v: boolean) =>
  db.exec(`insert into permissoes_membro (empresa_id, user_id, chave, permitido) values ('${E}', '${alvo}', '${chave}', ${v})`);

const salvar = (u: string | null, o: { cliente?: string; servico?: string; valores?: string; andamento?: string; mudancas?: string; base?: string | null } = {}) =>
  como(u, `select salvar_observacao_cliente('${o.cliente ?? C1}', '${o.servico ?? TINT}', '${o.valores ?? '{"tintura_acao":12}'}'::jsonb,
    '${o.andamento ?? '[]'}'::jsonb, '${o.mudancas ?? '[["Primeira observação","",""]]'}'::jsonb, ${o.base ? `'${o.base}'` : 'null'})::text as em`);
const modelo = (u: string | null, o: { empresa?: string; cat?: string; catId?: string; sv?: string; campos?: string; usa?: string; base?: string | null }) => {
  const q = (v?: string | null) => (v ? `'${v}'` : 'null');
  return como(u, `select salvar_modelo_observacao('${o.empresa ?? E}', ${q(o.cat)}, ${q(o.catId)}, ${q(o.sv)}, '${o.campos ?? '[]'}'::jsonb, ${q(o.usa)}, ${q(o.base)})::text as em`);
};
const em = (r: Linha[] | string) => { if (typeof r === 'string') throw new Error(r); return r[0].em as string; };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create type perfil_role as enum ('owner', 'gestor', 'profissional');
    create table users (id uuid primary key, nome text not null);
    create table empresas (id uuid primary key, owner_id uuid, nome text, taxa_reserva numeric);
    create table empresa_membros (id uuid primary key default gen_random_uuid(), empresa_id uuid, user_id uuid, role perfil_role, ativo boolean default true);
    create table categorias_servico (id uuid primary key, empresa_id uuid);
    create table servicos (id uuid primary key, empresa_id uuid, nome text);
    create table clientes (id uuid primary key, empresa_id uuid, nome text, criado_por uuid);
    create table agendamentos (id uuid primary key, empresa_id uuid, profissional_id uuid, cliente_id uuid, data_hora_inicio timestamptz, observacao text, lembrete_30min_em timestamptz);
    create table notificacoes (id uuid primary key default gen_random_uuid(), user_id uuid, titulo text);
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    ${['empresas', 'clientes', 'storage.objects'].map(t => `alter table ${t} enable row level security;`).join('\n')}
    grant usage on schema auth, storage to authenticated, anon;
    alter default privileges in schema public grant all on tables to authenticated, anon;
    grant all on all tables in schema public, storage to authenticated, anon;
    create function minha_empresas() returns setof uuid language sql stable security definer as $$
      select empresa_id from public.empresa_membros where user_id = auth.uid() and ativo
      union select id from public.empresas where owner_id = auth.uid() $$;
  `);
  const s083 = migr('083_permissoes_configuraveis.sql').replace(/uuid_generate_v4/g, 'gen_random_uuid');
  await db.exec(s083.slice(s083.indexOf('create or replace function public.permissoes_chaves'), s083.indexOf('-- ── 4. minhas_permissoes')));
  // Policy real de clientes e trava real de empresas (só a dona muda o que não é taxa).
  await db.exec(s083.slice(s083.indexOf('drop policy if exists "clientes: membro ve"'), s083.indexOf('drop policy if exists "clientes: membro pode inserir"')));
  await db.exec(s083.slice(s083.indexOf('drop policy if exists "empresas: gestor pode atualizar"'), s083.indexOf('-- pagamentos (075, conforme')));
  await db.exec(`create policy "empresas: ver" on empresas for select using (id in (select minha_empresas()));
    create policy "empresas: owner pode editar" on empresas for all using (owner_id = auth.uid());`);
  const s115 = migr('115_observacoes_atendimento.sql');
  await db.exec(s115);
  await db.exec(s115); // idempotente
  await db.exec(`
    insert into users values ${[[DONA, 'Dona'], [GEST, 'Gestora'], [P1, 'Ana'], [P2, 'Bia'], [EX, 'Ex'], [DONA2, 'Outra']].map(([u, n]) => `('${u}','${n}')`).join(',')};
    insert into empresas values ('${E}','${DONA}','Estúdio',10),('${E2}','${DONA2}','Outro',10);
    insert into empresa_membros (empresa_id, user_id, role, ativo) values
      ('${E}','${DONA}','owner',true),('${E}','${GEST}','gestor',true),('${E}','${P1}','profissional',true),
      ('${E}','${P2}','profissional',true),('${E}','${EX}','profissional',false),('${E2}','${DONA2}','owner',true);
    insert into categorias_servico values ('${CAT}','${E}'),('${CATX}','${E2}');
    insert into servicos values ('${TINT}','${E}','Tintura'),('${EXT}','${E}','Extensão'),('${MANUT}','${E}','Manutenção'),('${LASH}','${E}','Lash'),('${SVX}','${E2}','Outro');
    insert into clientes values ('${C1}','${E}','Marina','${DONA}'),('${C2}','${E}','Paula','${DONA}'),('${CX}','${E2}','Rita','${DONA2}');
    insert into agendamentos values ('${AG}','${E}','${P1}','${C1}','2026-12-28 14:00+00',null,null);
  `);
}, 60_000);

beforeEach(async () => {
  await db.exec(`reset role; select set_config('app.uid', '', false); delete from observacoes_cliente; delete from observacao_modelos; delete from permissoes_membro; delete from storage.objects;
    update empresas set aviso_antecedencia_min = 30, aviso_com_observacao = true; update agendamentos set data_hora_inicio = '2026-12-28 14:00+00', lembrete_30min_em = null;`);
});

describe('115: observação da cliente', () => {
  it('grava a observação e o histórico juntos, com quem e quando vindos do banco', async () => {
    const quando = em(await salvar(P1));
    const [o] = (await db.query<Linha>('select *, atualizado_em::text em from observacoes_cliente')).rows;
    expect(o).toMatchObject({ empresa_id: E, cliente_id: C1, servico_id: TINT, valores: { tintura_acao: 12 }, atualizado_por: P1, em: quando });
    const h = (await db.query<Linha>('select por, mudancas from observacoes_cliente_historico')).rows;
    expect(h).toEqual([{ por: P1, mudancas: [['Primeira observação', '', '']] }]);
  });

  it('recusa quem abriu antes de outra pessoa salvar, sem perder o que foi salvo', async () => {
    const base = em(await salvar(P1));
    expect(await salvar(P2, { valores: '{"a":1}' })).toContain('mudou em outro aparelho'); // abriu quando não existia
    const novo = em(await salvar(P2, { valores: '{"a":2}', base }));
    expect(await salvar(P1, { valores: '{"a":3}', base })).toContain('mudou em outro aparelho');
    expect((await db.query<Linha>('select valores from observacoes_cliente')).rows).toEqual([{ valores: { a: 2 } }]);
    expect((await db.query('select 1 from observacoes_cliente_historico')).rows).toHaveLength(2);
    expect(novo > base).toBe(true);
  });

  it('anotar exige "clientes.editar"; ler exige ver a cliente', async () => {
    em(await salvar(DONA));
    await permitir(P1, 'clientes.editar', false);
    expect(await salvar(P1, { servico: LASH })).toContain('não tem permissão');
    expect(await como(P1, 'select id from observacoes_cliente')).toHaveLength(1);
    // Sem "ver todas", P2 não vê a Marina (não atendeu nem cadastrou); P1 atendeu e continua vendo.
    await permitir(P2, 'clientes.ver_todas', false);
    await permitir(P1, 'clientes.ver_todas', false);
    expect(await como(P2, 'select id from observacoes_cliente')).toEqual([]);
    expect(await como(P2, 'select id from observacoes_cliente_historico')).toEqual([]);
    expect(await salvar(P2, { servico: LASH })).toContain('não tem permissão');
    expect(await como(P1, 'select id from observacoes_cliente')).toHaveLength(1);
    expect(await como(P1, 'select id from observacoes_cliente_historico')).toHaveLength(1);
  });

  it('outra empresa, vínculo desativado e sem login não leem nem gravam', async () => {
    em(await salvar(DONA));
    for (const u of [EX, DONA2]) {
      expect(await como(u, 'select id from observacoes_cliente')).toEqual([]);
      expect(await salvar(u, { servico: LASH })).toContain('não tem permissão');
    }
    expect(await como(null, 'select id from observacoes_cliente')).toContain('permission denied');
    expect(await salvar(null)).toContain('permission denied');
    expect(await salvar(DONA, { servico: SVX })).toContain('não é da empresa');
    expect(await salvar(DONA, { cliente: CX })).toContain('não tem permissão');
  });

  it('a tabela não aceita escrita direta, nem da dona', async () => {
    em(await salvar(DONA));
    expect(await como(DONA, `update observacoes_cliente set valores = '{}'`)).toContain('permission denied');
    expect(await como(DONA, 'delete from observacoes_cliente_historico')).toContain('permission denied');
    expect(await como(DONA, `insert into observacao_modelos (empresa_id, categoria) values ('${E}', 'cilios')`)).toContain('permission denied');
  });

  it('recusa formato errado, nada mudado e texto enorme', async () => {
    expect(await salvar(DONA, { valores: '[]' })).toContain('nada para salvar');
    expect(await salvar(DONA, { andamento: '{}' })).toContain('nada para salvar');
    expect(await salvar(DONA, { mudancas: '[]' })).toContain('nada para salvar');
    expect(await salvar(DONA, { valores: JSON.stringify({ a: 'x'.repeat(20_001) }) })).toContain('longa demais');
  });

  it('excluir a cliente leva junto a observação e o histórico', async () => {
    em(await salvar(DONA, { cliente: C2 }));
    await db.exec(`begin; delete from clientes where id = '${C2}'`);
    expect((await db.query('select 1 from observacoes_cliente')).rows).toHaveLength(0);
    expect((await db.query('select 1 from observacoes_cliente_historico')).rows).toHaveLength(0);
    await db.exec('rollback');
  });
});

describe('115: campos por categoria e serviço', () => {
  const CAMPO = '[{"id":"k1","nome":"Cor","tipo":"texto","aviso":true}]';
  it('grava por categoria fixa, personalizada e serviço, uma linha para cada', async () => {
    const base = em(await modelo(GEST, { cat: 'cilios', campos: CAMPO }));
    em(await modelo(GEST, { catId: CAT, campos: CAMPO }));
    em(await modelo(GEST, { sv: TINT, campos: CAMPO }));
    em(await modelo(GEST, { cat: 'cilios', campos: '[]', base }));
    expect((await db.query<Linha>('select categoria, campos from observacao_modelos where categoria is not null')).rows).toEqual([{ categoria: 'cilios', campos: [] }]);
    expect(await como(P1, 'select id from observacao_modelos')).toHaveLength(3); // a equipe lê
    expect(await como(DONA2, 'select id from observacao_modelos')).toEqual([]);
  });
  it('só quem gerencia serviços, só na própria empresa, só um alvo', async () => {
    expect(await modelo(P1, { cat: 'cilios' })).toContain('não tem permissão');
    expect(await modelo(DONA2, { cat: 'cilios' })).toContain('não tem permissão');
    expect(await modelo(DONA, { sv: SVX })).toContain('não é da sua empresa');
    expect(await modelo(DONA, { catId: CATX })).toContain('não é da sua empresa');
    expect(await modelo(DONA, { cat: 'cilios', sv: TINT })).toContain('Escolha uma categoria ou um serviço');
    expect(await modelo(DONA, {})).toContain('Escolha uma categoria ou um serviço');
    await permitir(P1, 'servicos.gerenciar', true);
    em(await modelo(P1, { cat: 'cilios' }));
  });
  it('duas pessoas mudando ao mesmo tempo: a segunda é avisada', async () => {
    const base = em(await modelo(DONA, { sv: TINT, campos: CAMPO }));
    em(await modelo(GEST, { sv: TINT, campos: '[]', base }));
    expect(await modelo(DONA, { sv: TINT, campos: CAMPO, base })).toContain('mudaram em outro aparelho');
    expect(await modelo(DONA, { sv: TINT, campos: CAMPO })).toContain('mudaram em outro aparelho');
  });
  it('manutenção usa a observação da extensão: gravar em uma aparece na outra', async () => {
    em(await modelo(DONA, { sv: MANUT, usa: EXT }));
    em(await salvar(P1, { servico: MANUT, valores: '{"extensao_curv":"CC"}' }));
    expect((await db.query<Linha>('select servico_id from observacoes_cliente')).rows).toEqual([{ servico_id: EXT }]);
  });
  it('a ligação tem um nível só', async () => {
    em(await modelo(DONA, { sv: MANUT, usa: EXT }));
    expect(await modelo(DONA, { sv: LASH, usa: MANUT })).toContain('observação própria');
    expect(await modelo(DONA, { sv: EXT, usa: LASH })).toContain('observação própria');
    expect(await modelo(DONA, { sv: LASH, usa: LASH })).toContain('observação própria');
    expect(await modelo(DONA, { sv: LASH, usa: SVX })).toContain('não é da sua empresa');
    expect(await modelo(DONA, { cat: 'cilios', usa: EXT })).toContain('observação própria');
  });
});

describe('115: aviso antes do horário', () => {
  it('antecedência só nas opções da tela, e só a dona muda', async () => {
    const muda = (u: string, v: number) => como(u, `update empresas set aviso_antecedencia_min = ${v} where id = '${E}' returning aviso_antecedencia_min as v`);
    expect(await muda(DONA, 120)).toEqual([{ v: 120 }]);
    expect(await muda(DONA, 45)).toContain('empresas_aviso_antecedencia_check');
    expect(await muda(GEST, 60)).toContain('Só a dona altera');
    expect(await muda(P1, 60)).toEqual([]);
  });
  it('o aviso do sino guarda o atendimento e sobrevive quando ele é excluído', async () => {
    await db.exec(`begin; insert into notificacoes (user_id, titulo, agendamento_id) values ('${P1}', 'Marina às 11:00', '${AG}'); delete from agendamentos where id = '${AG}'`);
    expect((await db.query<Linha>('select titulo, agendamento_id from notificacoes')).rows).toEqual([{ titulo: 'Marina às 11:00', agendamento_id: null }]);
    await db.exec('rollback');
  });
  it('remarcar libera um aviso novo; mudar outra coisa não', async () => {
    const avisado = async () => (await db.query<Linha>(`select lembrete_30min_em is not null as v from agendamentos where id = '${AG}'`)).rows[0].v;
    await db.exec(`update agendamentos set lembrete_30min_em = now()`);
    await db.exec(`update agendamentos set observacao = 'vai a um casamento'`);
    await db.exec(`update agendamentos set data_hora_inicio = data_hora_inicio`);
    expect(await avisado()).toBe(true);
    await db.exec(`update agendamentos set data_hora_inicio = '2026-12-29 14:00+00'`);
    expect(await avisado()).toBe(false);
  });
});

describe('115: fotos', () => {
  const envia = (u: string | null, nome: string) => como(u, `insert into storage.objects (bucket_id, name) values ('observacoes', '${nome}')`);
  it('bucket privado; só no caminho da empresa e da cliente que a pessoa vê', async () => {
    expect((await db.query<Linha>(`select public from storage.buckets where id = 'observacoes'`)).rows).toEqual([{ public: false }]);
    expect(await envia(P1, `${E}/${C1}/a.jpg`)).toEqual([]);
    for (const nome of [`${E}/${CX}/a.jpg`, `${E2}/${C1}/a.jpg`, `${E2}/${CX}/a.jpg`, `${C1}/a.jpg`, 'a.jpg', `${E}/${C1}/b/a.jpg`]) {
      expect(await envia(P1, nome), nome).toContain('row-level security');
    }
    expect(await envia(DONA2, `${E}/${C1}/a.jpg`)).toContain('row-level security');
  });
  it('ler segue a cliente; enviar e apagar exigem "clientes.editar"', async () => {
    await envia(DONA, `${E}/${C1}/a.jpg`);
    await permitir(P1, 'clientes.editar', false);
    expect(await como(P1, 'select name from storage.objects')).toHaveLength(1);
    expect(await envia(P1, `${E}/${C1}/b.jpg`)).toContain('row-level security');
    expect(await como(P1, 'delete from storage.objects returning id')).toEqual([]);
    expect(await como(DONA2, 'select name from storage.objects')).toEqual([]);
    expect(await como(DONA, 'delete from storage.objects returning id')).toHaveLength(1);
  });
});
