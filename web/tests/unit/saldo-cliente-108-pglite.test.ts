// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/**
 * Migrations 107 e 108 (saldo da cliente; spec docs/specs/2026-12-11-saldo-cliente.md) em cima da
 * cadeia 090 → 106, em PGlite (nada de banco real). Esquema montado como em pendencias-100-pglite.
 * As funções minha_empresas/is_gestor_ou_owner das fixtures são largas demais: aqui são trocadas
 * por versões reais (membros + dona; gestora/dona) para a RLS da tabela nova ser testada de verdade.
 */
const raiz = join(process.cwd(), '..');
const migr = (n: string) => readFileSync(join(raiz, 'supabase', 'migrations', n), 'utf8');
const fixture = (n: string) => readFileSync(join(process.cwd(), 'tests', 'unit', 'fixtures', n), 'utf8');

const id = (pfx: string, n: number) => `00000000-0000-0000-0000-${pfx}${String(n).padStart(12 - pfx.length, '0')}`;
const E = id('e', 1);
const E2 = id('e', 2);
const DONA = id('d', 1);
const DONA2 = id('d', 2);
const P1 = id('a', 1);
const CL = id('c', 1);
const SV = id('f', 3);
const cmd = (n: number) => id('c0', n);
const ag = (n: number) => id('ab', n);

let db: PGlite;

async function como(user: string, negar = '') {
  await db.exec(`reset role;
    select set_config('app.uid', '${user}', false);
    select set_config('app.negar', '${negar}', false);
    select set_config('app.ver_equipe', '', false);
    set role authenticated;`);
}
async function admin<T = Record<string, unknown>>(q: string, p: unknown[] = []): Promise<T[]> {
  await db.exec('reset role');
  return (await db.query<T>(q, p)).rows;
}
async function erro(fn: () => Promise<unknown>): Promise<string> {
  try { await fn(); } catch (e) { return (e as Error).message; }
  return '(sem erro)';
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(fixture('schema-comanda-090.sql'));
  await db.exec(fixture('schema-cadeia-090-093.sql'));
  await db.exec(fixture('schema-alinhamentos-093.sql'));
  for (const m of ['090_comanda_tudo_ou_nada.sql', '091_taxa_cancelamento_por_atendimento.sql',
    '092_convites_e_historico_equipe.sql', '093_alinhamentos_finais.sql']) {
    await db.exec(migr(m));
  }
  await db.exec(`
    alter table empresa_membros add column if not exists id uuid default gen_random_uuid();
    create table avaliacoes (id uuid primary key default gen_random_uuid(), empresa_id uuid not null,
      agendamento_id uuid unique references agendamentos(id) on delete cascade, cliente_id uuid not null,
      profissional_id uuid, nota smallint not null, comentario text);
    alter table avaliacoes enable row level security;
    grant all on avaliacoes to authenticated;
  `);
  await db.exec(migr('094_agenda_status_avaliacao_preferencia.sql'));
  await db.exec(migr('095_clientes_endereco.sql'));
  await db.exec(fixture('schema-pacotes-096.sql'));
  await db.exec(fixture('schema-pendencias-100.sql'));
  await db.exec(`
    insert into empresas (id, owner_id, nome) values ('${E}', '${DONA}', 'Bellamore'), ('${E2}', '${DONA2}', 'Outra');
    insert into users (id, nome, email) values ('${DONA}', 'Dona', 'd@x.com'), ('${P1}', 'P1', 'p1@x.com'),
      ('${DONA2}', 'Dona2', 'd2@x.com');
    insert into empresa_membros (empresa_id, user_id, percentual_comissao, role, ativo) values
      ('${E}', '${P1}', 40, 'profissional', true);
    insert into clientes values ('${CL}', '${E}');
    insert into servicos values ('${SV}', '${E}', 'Drenagem');
  `);
  for (const m of ['096_pacotes_venda_unica.sql', '096_despesas_recorrentes_puladas.sql',
    '097_push_dispositivos_e_notificacoes.sql', '098_cartoes_restaurar_taxas_originais.sql',
    '099_pagbank_recalcular_taxas_cartao.sql']) {
    await db.exec(migr(m));
  }
  // 102–104 (push, histórico da equipe) e 106 não tocam a comanda: ficam de fora.
  for (const f of ['100_pendencias_dinheiro_falhas.sql', '101_conferencias_banco.sql', '105_vincular_pacote_comanda_fechada.sql']) {
    try { await db.exec(migr(f)); } catch (e) { throw new Error(f + ': ' + (e as Error).message); }
  }
  // RLS real nas funções de pertencimento (as das fixtures enxergam tudo).
  await db.exec(`
    create or replace function minha_empresas() returns setof uuid language sql stable security definer as $$
      select empresa_id from public.empresa_membros where user_id = auth.uid() and ativo
      union select id from public.empresas where owner_id = auth.uid() $$;
    create or replace function is_gestor_ou_owner(p uuid) returns boolean language sql stable security definer as $$
      select exists (select 1 from public.empresas where id = p and owner_id = auth.uid())
          or exists (select 1 from public.empresa_membros where empresa_id = p and user_id = auth.uid() and ativo and role = 'gestor') $$;
  `);

  await db.exec(migr('107_pagamento_metodo_saldo.sql'));
  await db.exec(migr('107_pagamento_metodo_saldo.sql'));
  await db.exec(migr('108_saldo_cliente.sql'));
  await db.exec(migr('108_saldo_cliente.sql')); // idempotente
  // Guarda de empresas da 083 (a fixture não a traz): o trigger chama a função que a 108 redefine.
  await db.exec(`
    alter table empresas add column if not exists taxa_reserva_ativa boolean default false;
    alter table empresas enable row level security;
    grant select, update on empresas to authenticated;
    create policy "empresas t: ver" on empresas for select using (true);
    create policy "empresas t: atualizar" on empresas for update
      using (tem_permissao(id, 'config.taxas')) with check (tem_permissao(id, 'config.taxas'));
    create trigger trg_empresas_nao_dona_so_taxas before update on empresas
      for each row execute function public.fn_empresas_nao_dona_so_taxas();
  `);
}, 120_000);

const cred = (n: number) => id('5a', n);

async function credito(n: number, valor: number, extra: { expira?: string; pagoEm?: string } = {}) {
  await admin(`insert into saldo_movimentos (id, empresa_id, cliente_id, tipo, valor, metodo, pago_em, expira_em)
    values ($1, $2, $3, 'credito', $4, 'pix', coalesce($5::timestamptz, now()), $6::timestamptz)`,
    [cred(n), E, CL, valor, extra.pagoEm ?? null, extra.expira ?? null]);
}
const disponivel = async () => {
  await como(DONA);
  return Number((await db.query<{ s: string }>('select public.saldo_disponivel_cliente($1) as s', [CL])).rows[0].s);
};
async function comandaCom(n: number) {
  await admin(`insert into comandas (id, empresa_id, clientes_id, status) values ($1, $2, $3, 'fechada')`, [cmd(n), E, CL]);
}
const pagarSaldo = (pid: string, comanda: string, valor: number) =>
  admin(`insert into pagamentos (id, empresa_id, comanda_id, valor, metodo, status) values ($1, $2, $3, $4, 'saldo', 'pago')`,
    [pid, E, comanda, valor]);
const pg = (n: number) => id('5b', n);

describe('108 — saldo da cliente', () => {
  it('crédito soma no disponível', async () => {
    await credito(1, 300);
    expect(await disponivel()).toBe(300);
  });

  it('pagamento com saldo cria uso e baixa o disponível', async () => {
    await comandaCom(1);
    await pagarSaldo(pg(1), cmd(1), 150);
    expect(await disponivel()).toBe(150);
    const usos = await admin<{ credito_id: string; valor: string }>(
      `select credito_id, valor from saldo_movimentos where pagamento_id = $1`, [pg(1)]);
    expect(usos.map(u => [u.credito_id, Number(u.valor)])).toEqual([[cred(1), 150]]);
  });

  it('recusa pagamento acima do saldo', async () => {
    await comandaCom(2);
    expect(await erro(() => pagarSaldo(pg(2), cmd(2), 500))).toMatch(/Saldo da cliente insuficiente/);
  });

  it('apagar o pagamento devolve o saldo', async () => {
    await admin('delete from pagamentos where id = $1', [pg(1)]);
    expect(await disponivel()).toBe(300);
  });

  it('usa primeiro o crédito que vence antes', async () => {
    await credito(2, 50, { expira: '2099-01-01' });
    await comandaCom(3);
    await pagarSaldo(pg(3), cmd(3), 80);
    const usos = await admin<{ credito_id: string; valor: string }>(
      `select credito_id, valor from saldo_movimentos where pagamento_id = $1 order by valor`, [pg(3)]);
    expect(usos.map(u => [u.credito_id, Number(u.valor)])).toEqual([[cred(1), 30], [cred(2), 50]]);
  });

  it('crédito vencido não conta no disponível', async () => {
    await credito(3, 999, { pagoEm: '2020-01-01', expira: '2020-02-01' });
    expect(await disponivel()).toBe(270); // 300 + 50 − 80; o vencido fica fora
  });

  it('saldo exige comanda com cliente', async () => {
    await admin(`insert into comandas (id, empresa_id, status) values ($1, $2, 'fechada')`, [cmd(4), E]);
    expect(await erro(() => pagarSaldo(pg(4), cmd(4), 10))).toMatch(/escolha uma cliente cadastrada/);
  });

  it('profissional lança crédito; ajuste só gestora/dona', async () => {
    await como(P1);
    await db.query(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, metodo, pago_em)
      values ($1, $2, 'credito', 20, 'dinheiro', now())`, [E, CL]);
    expect(await erro(() => db.query(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, credito_id)
      values ($1, $2, 'ajuste', 5, $3)`, [E, CL, cred(1)]))).toMatch(/row-level security/);
  });

  it('outra empresa não lê o saldo', async () => {
    await como(DONA2);
    expect((await db.query('select count(*)::int as n from saldo_movimentos')).rows[0]).toEqual({ n: 0 });
  });

  it('fechar_comanda, editar_comanda e editar_comanda_v2 aceitam o método saldo', async () => {
    await admin('reset role');
    const defs = await admin<{ p: string; d: string }>(
      `select p.proname as p, pg_get_functiondef(p.oid) as d from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname in ('fechar_comanda', 'editar_comanda', 'editar_comanda_v2')`);
    expect(defs.map(x => x.p).sort()).toEqual(['editar_comanda', 'editar_comanda_v2', 'fechar_comanda']);
    for (const x of defs) expect(x.d, x.p).toContain(`'cortesia', 'saldo')`);
  });

  it('pagamento pendente não consome saldo; ao virar pago consome', async () => {
    await comandaCom(5);
    await admin(`insert into pagamentos (id, empresa_id, comanda_id, valor, metodo, status) values ($1, $2, $3, 10, 'saldo', 'pendente')`,
      [pg(5), E, cmd(5)]);
    const antes = await disponivel();
    await admin(`update pagamentos set status = 'pago' where id = $1`, [pg(5)]);
    expect(await disponivel()).toBe(antes - 10);
    await admin(`delete from pagamentos where id = $1`, [pg(5)]);
    expect(await disponivel()).toBe(antes);
  });

  it('ajuste acima do que resta do crédito é recusado', async () => {
    await admin(`insert into users (id, nome, email) values ($1, 'Ges', 'g@x.com')`, [id('a', 9)]);
    await admin(`insert into empresa_membros (empresa_id, user_id, percentual_comissao, role, ativo)
      values ($1, $2, 0, 'gestor', true)`, [E, id('a', 9)]);
    await credito(7, 40);
    await como(id('a', 9));
    expect(await erro(() => db.query(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, credito_id)
      values ($1, $2, 'ajuste', 41, $3)`, [E, CL, cred(7)]))).toMatch(/não pode passar do que resta/);
    await db.query(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, credito_id)
      values ($1, $2, 'ajuste', 40, $3)`, [E, CL, cred(7)]); // zera o crédito 7
  });

  it('saldo_clientes_em_aberto soma o disponível da empresa', async () => {
    const disp = await disponivel();
    const r = await db.query<{ s: string }>('select public.saldo_clientes_em_aberto($1) as s', [E]);
    expect(Number(r.rows[0].s)).toBe(disp); // só há uma cliente com saldo; vencido fica fora dos dois
    expect(disp).toBeGreaterThan(0);
  });

  it('fechar_comanda com pagamento em saldo baixa o disponível e não vira desconto', async () => {
    const antes = await disponivel(); // 290
    await admin(`insert into agendamentos (id, empresa_id, profissional_id, cliente_id, servico_id, valor, status)
      values ($1, $2, $3, $4, $5, 150, 'concluido')`, [ag(1), E, P1, CL, SV]);
    await como(P1);
    await db.query('select public.fechar_comanda($1::jsonb)', [JSON.stringify({
      comanda_id: cmd(9), empresa_id: E, cliente_id: CL, desconto: 0,
      atendimentos: [{ agendamento_id: ag(1), valor: 150 }], itens: [],
      pagamentos: [{ valor: 150, metodo: 'saldo', parcelas: 1, bandeira: null, maquininha_id: null, taxa_perc: null }],
    })]);
    expect(await disponivel()).toBe(antes - 150);
    const [c] = await admin<{ desconto: string; valor_total: string }>(
      'select desconto, valor_total from comandas where id = $1', [cmd(9)]);
    expect(Number(c.desconto)).toBe(0);
    expect(Number(c.valor_total)).toBe(150);
  });

  it('gestora da empresa lança ajuste que baixa o disponível', async () => {
    const antes = await disponivel();
    await como(id('a', 9));
    await db.query(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, credito_id)
      values ($1, $2, 'ajuste', 5, $3)`, [E, CL, cred(1)]);
    expect(await disponivel()).toBe(antes - 5);
  });

  const editarV2 = (pagamentos: unknown[]) => db.query('select public.editar_comanda_v2($1::jsonb)', [JSON.stringify({
    comanda_id: cmd(9), empresa_id: E, desconto: 0, atendimentos: [{ agendamento_id: ag(1), valor: 150 }], itens: [], pagamentos,
  })]);

  it('editar_comanda_v2 sem mudar o pagamento em saldo mantém o disponível', async () => {
    const antes = await disponivel();
    const [{ id: pid }] = await admin<{ id: string }>(`select id from pagamentos where comanda_id = $1 and metodo = 'saldo'`, [cmd(9)]);
    await como(P1);
    await editarV2([{ pagamento_id: pid, valor: 150, metodo: 'saldo' }]);
    expect(await disponivel()).toBe(antes);
  });

  it('editar_comanda_v2 baixando o saldo usado devolve a diferença', async () => {
    const antes = await disponivel();
    await como(P1);
    await editarV2([{ valor: 100, metodo: 'saldo' }, { valor: 50, metodo: 'pix' }]);
    expect(await disponivel()).toBe(antes + 50);
    const [u] = await admin<{ s: string }>(
      `select coalesce(sum(m.valor), 0) as s from saldo_movimentos m join pagamentos p on p.id = m.pagamento_id where p.comanda_id = $1`, [cmd(9)]);
    expect(Number(u.s)).toBe(100);
  });
});

describe('108 — guarda de empresas deixa saldo_* como taxa_*', () => {
  const GESTORA = id('a', 9); // criada no teste de ajuste acima
  const atualizar = (q: string) => db.query(`update empresas set ${q} where id = $1 returning id`, [E]);

  it('gestora com config.taxas muda saldo_* e taxa_*', async () => {
    await como(GESTORA);
    expect((await atualizar('saldo_expira_ativo = true, saldo_validade_dias = 60')).rows).toHaveLength(1);
    expect((await atualizar('taxa_reserva_ativa = true')).rows).toHaveLength(1);
    expect(await erro(() => atualizar("nome = 'Outro nome'"))).toMatch(/Só a dona/);
  });

  it('profissional sem config.taxas não muda saldo_*', async () => {
    await como(P1, 'config.taxas');
    expect((await atualizar('saldo_validade_dias = 30')).rows).toHaveLength(0);
    const [e] = await admin<{ saldo_validade_dias: number }>('select saldo_validade_dias from empresas where id = $1', [E]);
    expect(e.saldo_validade_dias).toBe(60);
  });
});
