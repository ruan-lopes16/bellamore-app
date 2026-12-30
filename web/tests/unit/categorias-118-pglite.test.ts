// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { CATEGORIA_COR, CATEGORIA_LABEL, SUGESTOES_CATEGORIA, type CategoriaCustom } from '@shared/categorias';
import { adicionarCategorias, excluirCategoria, salvarCategoria } from '@shared/categorias-consultas';
import { camposDaObservacao, type ModeloObs } from '@shared/observacoes';

/** Migration 118 em PGlite (nada de banco real). Só a dona da empresa tem servicos.gerenciar. */
const sql118 = readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', '118_categorias_editaveis.sql'), 'utf8');
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const E = id(1), E2 = id(2), DONA = id(10), PROF = id(12);
let db: PGlite;
type Linha = Record<string, unknown>;
const q = async (sql: string) => (await db.query<Linha>(sql)).rows;
async function como(user: string, sql: string): Promise<Linha[] | string> {
  await db.exec(`reset role; select set_config('app.uid', '${user}', false); set role authenticated;`);
  try { return await q(sql); } catch (e) { return (e as Error).message; } finally { await db.exec('reset role'); }
}
const servico = async (n: number) => (await q(`select s.categoria, c.nome, c.origem from servicos s left join categorias_servico c on c.id = s.categoria_id where s.id = '${id(n)}'`))[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role;
    create table empresas (id uuid primary key);
    create function uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create function pode(e uuid) returns boolean language sql stable as $$ select e = '${E}' and uid() = '${DONA}' $$;
    alter default privileges in schema public grant all on tables to authenticated;
    create table categorias_servico (id uuid primary key default gen_random_uuid(), empresa_id uuid not null references empresas(id) on delete cascade, nome text not null, cor text not null, icone text not null);
    create unique index categorias_servico_empresa_nome_uniq on categorias_servico (empresa_id, lower(nome));
    create table servicos (id uuid primary key default gen_random_uuid(), empresa_id uuid not null references empresas(id) on delete cascade, nome text, categoria text,
      categoria_id uuid references categorias_servico(id) on delete set null, check (categoria is null or categoria_id is null));
    create table observacao_modelos (id uuid primary key default gen_random_uuid(), empresa_id uuid references empresas(id) on delete cascade, categoria text,
      categoria_id uuid references categorias_servico(id) on delete cascade, campos jsonb default '[]');
    create unique index on observacao_modelos (empresa_id, categoria_id) where categoria_id is not null;
    alter table servicos enable row level security; alter table categorias_servico enable row level security;
    create policy s on servicos for all using (pode(empresa_id)) with check (pode(empresa_id));
    create policy c on categorias_servico for all using (pode(empresa_id)) with check (pode(empresa_id));
    insert into empresas values ('${E}'), ('${E2}');
    insert into categorias_servico (id, empresa_id, nome, cor, icone) values ('${id(50)}', '${E}', 'massagem', '#DC2626', 'Heart'), ('${id(51)}', '${E}', 'unhas', '#DC2626', 'Hand');
    insert into servicos (id, empresa_id, nome, categoria, categoria_id) values
      ('${id(20)}', '${E}', 'Volume', 'cilios', null), ('${id(21)}', '${E}', 'Outro volume', 'cilios', null), ('${id(22)}', '${E}', 'Avulso', 'outros', null),
      ('${id(23)}', '${E}', 'Relax', null, '${id(50)}'), ('${id(24)}', '${E}', 'Gel', 'unhas', null), ('${id(25)}', '${E2}', 'Buço', 'depilacao', null), ('${id(26)}', '${E}', 'Sem', null, null);
    insert into observacao_modelos (empresa_id, categoria) values ('${E}', 'cilios'), ('${E}', 'outros'), ('${E}', 'pele');
  `);
  await db.exec(sql118); await db.exec(sql118); // idempotente
}, 60_000);

describe('118: conversão', () => {
  it('as fixas em uso viram categorias da empresa, com serviços e campos junto', async () => {
    expect(await servico(20)).toEqual({ categoria: null, nome: 'Cílios', origem: 'cilios' });
    expect(await servico(21)).toEqual({ categoria: null, nome: 'Cílios', origem: 'cilios' });
    expect(await servico(25)).toMatchObject({ nome: 'Depilação' });
    expect(await q(`select c.nome from observacao_modelos m join categorias_servico c on c.id = m.categoria_id order by 1`)).toEqual([{ nome: 'Cílios' }, { nome: 'Pele' }]);
  });
  it('a criada com o mesmo nome é aproveitada; "outros", sem categoria e as da empresa ficam como estavam', async () => {
    expect(await servico(24)).toEqual({ categoria: null, nome: 'unhas', origem: 'unhas' });
    expect(await servico(22)).toMatchObject({ categoria: 'outros', nome: null });
    expect(await servico(26)).toMatchObject({ categoria: null, nome: null });
    expect(await servico(23)).toEqual({ categoria: null, nome: 'massagem', origem: null });
    expect((await q(`select count(*)::int n from categorias_servico where empresa_id = '${E}'`))[0].n).toBe(4);
  });
  it('nome e cor das sugestões iguais aos do código', async () => {
    await db.exec(`insert into empresas values ('${id(3)}')`);
    for (const k of SUGESTOES_CATEGORIA) {
      const [{ novo }] = await q(`select fn_categoria_da_sugestao('${id(3)}', '${k}') novo`);
      const [c] = await q(`select * from categorias_servico where id = '${novo}'`);
      expect(c).toMatchObject({ nome: CATEGORIA_LABEL[k], cor: CATEGORIA_COR[k], icone: k, origem: k });
    }
    expect((await q(`select fn_categoria_da_sugestao('${id(3)}', 'outros') x`))[0].x).toBeNull();
  });
});

describe('118: dia a dia', () => {
  it('serviço com a chave da sugestão cria a categoria uma vez, mesmo renomeada depois', async () => {
    await como(DONA, `insert into servicos (id, empresa_id, nome, categoria) values ('${id(30)}', '${E}', 'Noiva', 'maquiagem')`);
    expect(await servico(30)).toEqual({ categoria: null, nome: 'Maquiagem', origem: 'maquiagem' });
    await como(DONA, `update categorias_servico set nome = 'Make' where origem = 'maquiagem' and empresa_id = '${E}'`);
    await como(DONA, `insert into servicos (id, empresa_id, nome, categoria) values ('${id(31)}', '${E}', 'Social', 'maquiagem')`);
    expect(await servico(31)).toMatchObject({ nome: 'Make' });
  });
  it('trocar para uma sugestão numa edição também funciona', async () => {
    await como(DONA, `update servicos set categoria = 'sobrancelhas', categoria_id = null where id = '${id(31)}'`);
    expect(await servico(31)).toMatchObject({ nome: 'Sobrancelhas' });
  });
  it('quem não gerencia serviços não cria categoria por esse caminho', async () => {
    expect(await como(PROF, `insert into servicos (empresa_id, nome, categoria) values ('${E}', 'x', 'dermaplaning')`)).toContain('row-level security');
    expect(await como(PROF, `select fn_categoria_da_sugestao('${E}', 'dermaplaning')`)).toContain('row-level security');
  });
  it('não exclui categoria com serviço, mas exclui a vazia', async () => {
    expect(await como(DONA, `delete from categorias_servico where origem = 'cilios' and empresa_id = '${E}'`)).toContain('tem 2 serviços');
    expect(await como(DONA, `delete from categorias_servico where id = '${id(50)}'`)).toContain('tem 1 serviço ');
    await como(DONA, `delete from servicos where id = '${id(23)}'`);
    expect(await como(DONA, `delete from categorias_servico where id = '${id(50)}' returning nome`)).toEqual([{ nome: 'massagem' }]);
  });
  it('excluir a empresa continua levando tudo junto', async () => {
    await db.exec(`delete from empresas where id = '${E2}'`);
    expect(await q(`select 1 from categorias_servico where empresa_id = '${E2}'`)).toEqual([]);
  });
});

describe('gravações da tela', () => {
  type R = { data?: unknown; count?: number; error: unknown };
  /** Cliente falso: devolve as respostas na ordem e guarda o que foi inserido. */
  function falso(respostas: R[]) {
    const inseridos: Linha[][] = [], tabelas: string[] = [];
    const cadeia = (r: R): unknown => new Proxy({}, { get: (_t, p) => (p === 'then' ? (ok: (v: R) => void) => ok(r) : (v: unknown) => { if (p === 'insert') inseridos.push(v as Linha[]); if (p === 'delete') tabelas.push('delete'); return cadeia(r); }) });
    return { inseridos, tabelas, db: { from: () => cadeia(respostas.shift()!), rpc: () => Promise.resolve({ data: null, error: null }) } as never };
  }
  it('sem a 118, grava de novo sem a origem', async () => {
    const f = falso([{ data: null, error: { code: 'PGRST204' } }, { data: [{ id: 'a' }], error: null }]);
    await adicionarCategorias(f.db, 'e', ['cilios'], [' Massagem ']);
    expect(f.inseridos[0][0]).toMatchObject({ nome: 'Cílios', icone: 'cilios', origem: 'cilios' });
    expect(f.inseridos[1].map(l => l.nome)).toEqual(['Cílios', 'Massagem']);
    expect(f.inseridos[1].some(l => 'origem' in l)).toBe(false);
  });
  it('confere o uso antes de excluir e traduz nome repetido', async () => {
    const f = falso([{ count: 2, error: null }]);
    await expect(excluirCategoria(f.db, 'e', 'c')).rejects.toThrow('tem 2 serviços');
    expect(f.tabelas).toEqual([]);
    await expect(salvarCategoria(falso([{ data: null, error: { code: '23505' } }]).db, 'e', { nome: 'x', cor: '', icone: '' })).rejects.toThrow('Já existe');
  });
  it('categoria renomeada mantém os campos prontos da sugestão', () => {
    const c: CategoriaCustom = { id: 'c', empresa_id: 'e', nome: 'Lash', cor: '#4F46E5', icone: 'cilios', origem: 'cilios' };
    const s = { id: 's', nome: 'Volume russo', categoria: null, categoria_id: 'c', personalizada: c };
    const antes = { ...s, categoria: 'cilios', categoria_id: null, personalizada: null };
    const nada: ModeloObs[] = [];
    expect(camposDaObservacao(nada, s)).toEqual(camposDaObservacao(nada, antes));
    expect(camposDaObservacao(nada, s).length).toBeGreaterThan(2);
  });
});
