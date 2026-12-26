// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { MOTIVOS_SAIDA } from '@shared/estoque-motivos';

/** Migration 112 (compra e motivo da saída) sobre as tabelas da 001, em PGlite (nada de banco real). */
const migr = (n: string) => readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', n), 'utf8');
const sql112 = migr('112_estoque_compras_e_motivos.sql');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), DONA = id(10), COLA = id(20), LUVA = id(21), VELHO = id(22), DE_FORA = id(23), C1 = id(30);
let db: PGlite;

const linhas = async <T = Record<string, unknown>>(q: string) => (await db.query<T>(q)).rows;
const s001 = migr('001_initial_schema.sql');
const trecho = (de: string, ate: string) => s001.slice(s001.indexOf(de), s001.indexOf(ate, s001.indexOf(de)));

/** Chama como usuária logada; `negar` = permissões que ela não tem. */
async function como<T>(q: string, args: unknown[], negar = ''): Promise<T> {
  await db.exec(`reset role; select set_config('app.uid', '${DONA}', false), set_config('app.negar', '${negar}', false); set role authenticated;`);
  try { return (await db.query<{ r: T }>(`select ${q} as r`, args)).rows[0].r; } finally { await db.exec('reset role'); }
}
const compra = (d: Record<string, unknown>, negar = '') => como<{ repetida: boolean; valor_total: number; produtos: string[] }>(
  'registrar_compra_estoque($1::jsonb)',
  [JSON.stringify({ id: C1, empresa_id: E, data: '2026-12-20', pagamento: 'pago', itens: [{ produto_id: COLA, quantidade: 2, valor: 100 }], ...d })], negar);
const saida = (tipo: string | null, motivo: string | null, qtd = 1, negar = '') =>
  como<string>('registrar_saida_estoque($1, $2, $3, $4)', [COLA, qtd, tipo, motivo], negar);
const produto = async (p: string) => (await linhas<{ s: number; c: number }>(`select estoque_atual::float s, preco_custo::float c from produtos where id = '${p}'`))[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create function uuid_generate_v4() returns uuid language sql as $$ select gen_random_uuid() $$;
    create table empresas (id uuid primary key); create table users (id uuid primary key); create table agendamentos (id uuid primary key);
    insert into empresas values ('${E}'), ('${id(2)}'); insert into users values ('${DONA}');
    create function tem_permissao(p uuid, k text) returns boolean language sql stable as $$
      select p = '${E}'::uuid and auth.uid() is not null and position(k in coalesce(current_setting('app.negar', true), '')) = 0 $$;
    create function minha_empresas() returns setof uuid language sql stable as $$ select '${E}'::uuid $$;
  `);
  await db.exec(trecho('create table public.produtos', '-- Atualiza estoque_atual'));
  await db.exec(trecho('create type despesa_status', '-- ====='));
  await db.exec(migr('059_despesas_parcelas.sql')); await db.exec(migr('060_despesas_valor_total_compra.sql'));
  const s083 = migr('083_permissoes_configuraveis.sql');
  await db.exec(s083.slice(s083.indexOf('create or replace function public.atualizar_estoque()'), s083.indexOf('$$;', s083.indexOf('create or replace function public.atualizar_estoque()')) + 3));
  await db.exec(`
    create trigger trg_atualizar_estoque after insert on estoque_movimentos for each row execute function atualizar_estoque();
    alter table produtos add column tipo text not null default 'material' check (tipo in ('material','venda'));
    alter table produtos enable row level security; alter table estoque_movimentos enable row level security; alter table despesas enable row level security;
    create policy v on produtos for select using (empresa_id in (select minha_empresas()));
    create policy i on produtos for insert with check (tem_permissao(empresa_id, 'estoque.acessar'));
    create policy u on produtos for update using (tem_permissao(empresa_id, 'estoque.acessar'));
    create policy i on estoque_movimentos for insert with check (tem_permissao(empresa_id, 'estoque.acessar'));
    create policy v on estoque_movimentos for select using (empresa_id in (select minha_empresas()));
    create policy v on despesas for select using (tem_permissao(empresa_id, 'financeiro.ver'));
    create policy i on despesas for insert with check (tem_permissao(empresa_id, 'despesas.gerenciar'));
  `);
  await db.exec(sql112); await db.exec(sql112); // idempotente
  await db.exec('grant usage on schema auth to authenticated; grant select, insert, update, delete on all tables in schema public to authenticated;');
}, 60_000);

beforeEach(async () => {
  await db.exec(`reset role; delete from despesas; delete from estoque_movimentos; delete from estoque_compras; delete from produtos;
    insert into produtos (id, empresa_id, nome, unidade, estoque_atual, preco_custo, ativo) values
      ('${COLA}', '${E}', 'Cola', 'fr', 2, 30, true), ('${LUVA}', '${E}', 'Luva', 'cx', 0, 99, true),
      ('${VELHO}', '${E}', 'Velho', 'un', 5, 1, false), ('${DE_FORA}', '${id(2)}', 'De fora', 'un', 5, 1, true);`);
});

describe('112 — compra', () => {
  it('paga: soma o saldo, faz o custo médio e lança a despesa paga', async () => {
    expect(await compra({ fornecedor: 'Loja X' })).toMatchObject({ repetida: false, valor_total: 100, produtos: [COLA] });
    expect(await produto(COLA)).toEqual({ s: 4, c: 40 }); // (2x30 + 100) / 4
    expect(await linhas('select descricao, categoria, valor::float v, status::text s, recorrente, data_pagamento::text p, compra_estoque_id c from despesas'))
      .toEqual([{ descricao: 'Compra de estoque — Loja X: Cola', categoria: 'Produtos / Insumos', v: 100, s: 'pago', recorrente: false, p: '2026-12-20', c: C1 }]);
    expect(await linhas('select tipo::text t, valor_custo::float v, motivo m, compra_id c from estoque_movimentos'))
      .toEqual([{ t: 'entrada', v: 100, m: 'Compra — Loja X', c: C1 }]);
  });
  it('sem saldo, o custo é o desta compra', async () => {
    await compra({ itens: [{ produto_id: LUVA, quantidade: 4, valor: 50 }] });
    expect(await produto(LUVA)).toEqual({ s: 4, c: 12.5 });
  });
  it('repetir o envio não duplica', async () => {
    await compra({});
    expect(await compra({})).toMatchObject({ repetida: true, valor_total: 100 });
    expect((await produto(COLA)).s).toBe(4);
    expect(await linhas('select 1 from despesas')).toHaveLength(1);
  });
  it('pagar depois: pendente no vencimento', async () => {
    await compra({ pagamento: 'depois', vencimento: '2027-01-10' });
    expect(await linhas('select status::text s, data_vencimento::text v, data_pagamento p from despesas')).toEqual([{ s: 'pendente', v: '2027-01-10', p: null }]);
  });
  it('parcelada: soma exata, resto na última e dia 31 no fim do mês', async () => {
    await compra({ pagamento: 'parcelado', parcelas: 3, vencimento: '2026-12-31' });
    expect(await linhas('select valor::float v, data_vencimento::text d, parcela_atual n, total_parcelas t, recorrente r from despesas order by parcela_atual')).toEqual([
      { v: 33.33, d: '2026-12-31', n: 1, t: 3, r: false }, { v: 33.33, d: '2027-01-31', n: 2, t: 3, r: false }, { v: 33.34, d: '2027-02-28', n: 3, t: 3, r: false }]);
  });
  it('"já está no Financeiro" não lança despesa e dispensa a permissão de despesas', async () => {
    await compra({ pagamento: 'registrada' }, 'despesas.gerenciar');
    expect((await produto(COLA)).s).toBe(4);
    expect(await linhas('select 1 from despesas')).toHaveLength(0);
  });
  it('cadastra produto novo na mesma gravação', async () => {
    const r = await compra({ itens: [{ nome: ' Fita ', unidade: 'un', categoria: 'materiais', tipo: 'material', quantidade: 10, valor: 25 }] });
    expect(r.produtos).toHaveLength(1);
    expect(await linhas(`select nome, estoque_atual::float s, preco_custo::float c from produtos where nome = 'Fita'`)).toEqual([{ nome: 'Fita', s: 10, c: 2.5 }]);
  });
  it.each([
    ['sem permissão de estoque', {}, 'estoque.acessar', /permissão para movimentar/],
    ['sem permissão de despesas', {}, 'despesas.gerenciar', /permissão para lançar a despesa/],
    ['data futura', { data: '2999-01-01' }, '', /futuro/],
    ['sem vencimento', { pagamento: 'depois' }, '', /vencimento/],
    ['vencimento antes da compra', { pagamento: 'depois', vencimento: '2026-12-01' }, '', /antes da compra/],
    ['25 parcelas', { pagamento: 'parcelado', parcelas: 25, vencimento: '2027-01-01' }, '', /2 a 24/],
    ['sem itens', { itens: [] }, '', /1 a 100/],
    ['quantidade zero', { itens: [{ produto_id: COLA, quantidade: 0, valor: 1 }] }, '', /maior que zero/],
    ['sem valor', { itens: [{ produto_id: COLA, quantidade: 1 }] }, '', /valor pago/],
    ['produto repetido', { itens: [{ produto_id: COLA, quantidade: 1, valor: 1 }, { produto_id: COLA, quantidade: 1, valor: 1 }] }, '', /repetido/],
    ['segundo produto inativo', { itens: [{ produto_id: COLA, quantidade: 1, valor: 1 }, { produto_id: VELHO, quantidade: 1, valor: 1 }] }, '', /inativo/],
    ['produto de outra empresa', { itens: [{ produto_id: DE_FORA, quantidade: 1, valor: 1 }] }, '', /não encontrado/],
  ])('recusa e não grava nada: %s', async (_n, d, negar, erro) => {
    await expect(compra(d as Record<string, unknown>, negar as string)).rejects.toThrow(erro as RegExp);
    expect(await produto(COLA)).toEqual({ s: 2, c: 30 });
    expect(await linhas('select 1 from estoque_compras')).toHaveLength(0);
    expect(await linhas('select 1 from estoque_movimentos')).toHaveLength(0);
    expect(await linhas('select 1 from despesas')).toHaveLength(0);
  });
});

describe('112 — saída com motivo', () => {
  it('grava motivo, texto e o custo da hora; devolve o saldo', async () => {
    expect(Number(await saida('limpeza', 'Limpeza — sala', 0.5))).toBe(1.5);
    await db.exec(`update produtos set preco_custo = 99 where id = '${COLA}'`);
    expect(await linhas('select motivo_tipo t, motivo m, valor_custo::float v from estoque_movimentos')).toEqual([{ t: 'limpeza', m: 'Limpeza — sala', v: 15 }]);
  });
  it('toda chave da tela que baixa estoque é aceita pelo banco', async () => {
    await db.exec(`update produtos set estoque_atual = 100 where id = '${COLA}'`);
    for (const m of MOTIVOS_SAIDA.filter(x => x.key !== 'venda')) await saida(m.key, 'texto');
    expect(await linhas('select 1 from estoque_movimentos')).toHaveLength(MOTIVOS_SAIDA.length - 1);
  });
  it('venda e comanda também gravam o custo, sem motivo_tipo', async () => {
    await db.exec(`insert into estoque_movimentos (empresa_id, produto_id, tipo, quantidade, motivo) values ('${E}', '${COLA}', 'saida', 1, 'Venda avulsa')`);
    expect(await linhas('select motivo_tipo t, valor_custo::float v from estoque_movimentos')).toEqual([{ t: null, v: 30 }]);
  });
  it.each([
    ['venda', 'x', 1, '', /faturamento/], [null, 'x', 1, '', /Escolha o motivo/], ['xyz', 'x', 1, '', /Escolha o motivo/],
    ['outro', '  ', 1, '', /Escreva o motivo/], ['limpeza', '', 3, '', /insuficiente/], ['limpeza', '', 0, '', /maior que zero/],
    ['limpeza', '', 1, 'estoque.acessar', /permissão/],
  ])('recusa motivo=%s texto=%s qtd=%s negar=%s', async (t, m, q, negar, erro) => {
    await expect(saida(t, m, q, negar)).rejects.toThrow(erro);
    expect((await produto(COLA)).s).toBe(2);
  });
});

it('compras: outra permissão não lê; funções fechadas para anon', async () => {
  await compra({});
  expect(await como<string>('(select count(*) from estoque_compras)', [], 'estoque.acessar').then(Number)).toBe(0);
  expect((await linhas<{ a: boolean; b: boolean }>(`select has_function_privilege('anon','registrar_compra_estoque(jsonb)','execute') a,
    has_function_privilege('anon','registrar_saida_estoque(uuid,numeric,text,text)','execute') b`))[0]).toEqual({ a: false, b: false });
});
