// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/**
 * Migration 110 (editar_comanda_v3: troca de dia, ajustes no mês atual e histórico) em cima da cadeia 090 → 109, em PGlite (nada de banco real).
 * Montagem igual à do teste da 109 (saldo-troco-repasse-109-pglite).
 */
const raiz = join(process.cwd(), '..');
const migr = (n: string) => readFileSync(join(raiz, 'supabase', 'migrations', n), 'utf8');
const fixture = (n: string) => readFileSync(join(process.cwd(), 'tests', 'unit', 'fixtures', n), 'utf8');

const id = (pfx: string, n: number) => `00000000-0000-0000-0000-${pfx}${String(n).padStart(12 - pfx.length, '0')}`;
const E = id('e', 1);
const DONA = id('d', 1);
const P1 = id('a', 1);
const P2 = id('a', 2);
const CL = id('c', 1);
const SV = id('f', 3);
const PR = id('f', 4);
const PK = id('f', 5);
const cmd = (n: number) => id('c0', n);
const ag = (n: number) => id('ab', n);
const ex = (n: number) => id('ee', n);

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
async function erro(fn: () => Promise<unknown>): Promise<{ code?: string; message: string }> {
  try { await fn(); } catch (e) { return { code: (e as { code?: string }).code, message: (e as Error).message }; }
  return { message: '(sem erro)' };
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
    insert into empresas (id, owner_id, nome) values ('${E}', '${DONA}', 'Bellamore');
    insert into users (id, nome, email) values ('${DONA}', 'Dona', 'd@x.com'), ('${P1}', 'Ana', 'p1@x.com'),
      ('${P2}', 'Bia', 'p2@x.com');
    insert into empresa_membros (empresa_id, user_id, percentual_comissao, role, ativo) values
      ('${E}', '${P1}', 40, 'profissional', true), ('${E}', '${P2}', 50, 'profissional', true);
    insert into clientes values ('${CL}', '${E}');
    insert into servicos values ('${SV}', '${E}', 'Drenagem');
    insert into produtos (id, empresa_id, nome, estoque_atual) values ('${PR}', '${E}', 'Creme', 10);
    insert into pacotes (id, empresa_id, validade_dias) values ('${PK}', '${E}', 90);
  `);
  for (const m of ['096_pacotes_venda_unica.sql', '096_despesas_recorrentes_puladas.sql',
    '097_push_dispositivos_e_notificacoes.sql', '098_cartoes_restaurar_taxas_originais.sql',
    '099_pagbank_recalcular_taxas_cartao.sql']) {
    await db.exec(migr(m));
  }
  for (const f of ['100_pendencias_dinheiro_falhas.sql', '101_conferencias_banco.sql', '105_vincular_pacote_comanda_fechada.sql']) {
    try { await db.exec(migr(f)); } catch (e) { throw new Error(f + ': ' + (e as Error).message); }
  }
  await db.exec(`
    create or replace function minha_empresas() returns setof uuid language sql stable security definer as $$
      select empresa_id from public.empresa_membros where user_id = auth.uid() and ativo
      union select id from public.empresas where owner_id = auth.uid() $$;
    create or replace function is_gestor_ou_owner(p uuid) returns boolean language sql stable security definer as $$
      select exists (select 1 from public.empresas where id = p and owner_id = auth.uid())
          or exists (select 1 from public.empresa_membros where empresa_id = p and user_id = auth.uid() and ativo and role = 'gestor') $$;
    -- A fixture só baixa; a de produção também soma a entrada (001/083).
    create or replace function atualizar_estoque() returns trigger language plpgsql security definer set search_path = public as $$ begin
      if new.tipo = 'saida' then update public.produtos set estoque_atual = estoque_atual - new.quantidade where id = new.produto_id; end if;
      if new.tipo = 'entrada' then update public.produtos set estoque_atual = estoque_atual + new.quantidade where id = new.produto_id; end if;
      return new; end $$;
    -- A fixture não traz as datas do atendimento (a 110 usa).
    alter table agendamentos add column if not exists data_hora_inicio timestamptz;
    alter table agendamentos add column if not exists data_hora_fim timestamptz;
    grant select on users to authenticated;
  `);
  await db.exec(migr('107_pagamento_metodo_saldo.sql'));
  await db.exec(migr('108_saldo_cliente.sql'));
  await db.exec(`
    alter table empresas add column if not exists taxa_reserva_ativa boolean default false;
    alter table empresas enable row level security;
    grant select, update on empresas to authenticated;
    create policy "empresas t: ver" on empresas for select using (true);
  `);
  await db.exec(migr('109_saldo_troco_repasse_taxa.sql'));
  try { await db.exec(migr('110_reabrir_comanda.sql')); } catch (e) { throw new Error('110: ' + (e as Error).message); }
  await db.exec(migr('110_reabrir_comanda.sql')); // idempotente
}, 120_000);

/** Atendimento em 2026-11-28 10:00–11:00 (Brasília) fechado hoje com comissão de Ana (40%). */
async function fecharEmNovembro(n: number, valor: number, extras: unknown[] = []) {
  await admin(`insert into agendamentos (id, empresa_id, profissional_id, cliente_id, servico_id, valor, status,
      data_hora_inicio, data_hora_fim)
    values ($1, $2, $3, $4, $5, $6, 'confirmado', '2026-11-28T13:00:00Z', '2026-11-28T14:00:00Z')`,
    [ag(n), E, P1, CL, SV, valor]);
  await como(P1);
  await db.query('select public.fechar_comanda($1::jsonb)', [JSON.stringify({
    comanda_id: cmd(n), empresa_id: E, cliente_id: CL, desconto: 0,
    atendimentos: [{ agendamento_id: ag(n), valor }], itens: extras,
    pagamentos: [{ valor: valor + extras.reduce((s: number, x) => s + (x as { valor_unit: number }).valor_unit, 0), metodo: 'pix' }],
  })]);
  // O fechamento foi "em novembro": comanda, comissões e pagamentos no dia do atendimento.
  await admin(`update comandas set fechada_at = '2026-11-28T21:00:00Z' where id = $1`, [cmd(n)]);
  await admin(`update comissoes set created_at = '2026-11-28T21:00:00Z'
    where agendamento_id = $1 or comanda_item_id in (select id from comanda_itens where comanda_id = $2)`, [ag(n), cmd(n)]);
  await admin(`update pagamentos set created_at = '2026-11-28T21:00:00Z' where comanda_id = $1`, [cmd(n)]);
}
const v3 = (n: number, valor: number, extra: Record<string, unknown> = {}) =>
  db.query<{ r: string | null }>('select public.editar_comanda_v3($1::jsonb) as r', [JSON.stringify({
    comanda_id: cmd(n), empresa_id: E, desconto: 0,
    atendimentos: [{ agendamento_id: ag(n), valor }], itens: [],
    pagamentos: [{ valor, metodo: 'pix' }], ...extra,
  })]);
const somaMes = async (tabela: 'receita_ajustes' | 'comissoes', mes: string) => {
  const col = tabela === 'receita_ajustes' ? 'valor' : 'valor_comissao';
  const data = tabela === 'receita_ajustes' ? 'data_ref' : 'created_at';
  const [r] = await admin<{ s: string | null }>(`select sum(${col}) s from ${tabela}
    where to_char(${data} at time zone 'America/Sao_Paulo', 'YYYY-MM') = $1`, [mes]);
  return Number(r.s ?? 0);
};
const mesAtual = new Date().toISOString().slice(0, 7);

describe('110 — editar_comanda_v3', () => {
  it('só troca de dia: atendimento, comanda e comissão pendente vão para a nova data; sem ajuste de valor', async () => {
    await fecharEmNovembro(1, 100);
    await como(P1);
    const [{ r }] = (await v3(1, 100, {
      atendimentos: [{ agendamento_id: ag(1), valor: 100, data_hora_inicio: '2026-12-02T13:00:00Z' }],
    })).rows;
    expect(r).not.toBeNull();
    expect(await admin(`select data_hora_inicio, data_hora_fim from agendamentos where id = $1`, [ag(1)]))
      .toEqual([{ data_hora_inicio: new Date('2026-12-02T13:00:00Z'), data_hora_fim: new Date('2026-12-02T14:00:00Z') }]);
    const [c] = await admin<{ fechada_at: Date; fechada_original_at: Date }>(
      `select fechada_at, fechada_original_at from comandas where id = $1`, [cmd(1)]);
    expect(c.fechada_at.toISOString()).toBe('2026-12-02T21:00:00.000Z');
    expect(c.fechada_original_at.toISOString()).toBe('2026-11-28T21:00:00.000Z');
    const [cm] = await admin<{ created_at: Date }>(`select created_at from comissoes where agendamento_id = $1`, [ag(1)]);
    expect(cm.created_at.toISOString()).toBe('2026-12-02T21:00:00.000Z');
    expect(await admin(`select count(*)::int n from receita_ajustes where comanda_id = $1`, [cmd(1)])).toEqual([{ n: 0 }]);
    const [alt] = await admin<{ mudancas: { tipo: string }[] }>(`select mudancas from comanda_alteracoes where id = $1`, [r]);
    expect(alt.mudancas.map(m => m.tipo)).toEqual(['data']);
  });

  it('valor sobe em comanda de outro mês: novembro fica igual, mês atual recebe +20 e +8 de comissão', async () => {
    await fecharEmNovembro(2, 100);
    const novAntes = await somaMes('receita_ajustes', '2026-11');
    await como(P1);
    const [{ r: alt2 }] = (await v3(2, 120, { pagamentos: [{ valor: 120, metodo: 'pix' }] })).rows;
    expect(await admin(`select valor from agendamentos where id = $1`, [ag(2)])).toEqual([{ valor: '120.00' }]);
    const pares = await admin<{ valor: string; data_ref: Date }>(
      `select valor, data_ref from receita_ajustes where comanda_id = $1 order by data_ref`, [cmd(2)]);
    expect(pares.map(p => p.valor)).toEqual(['-20.00', '20.00']);
    expect(pares[0].data_ref.toISOString()).toBe('2026-11-28T13:00:00.000Z');
    expect(await somaMes('receita_ajustes', '2026-11')).toBe(novAntes - 20);
    // Comissão: a original virou 48 (trigger 075); o par devolve novembro a 40 e põe +8 agora.
    const com = await admin<{ valor_comissao: string; status: string; alteracao_id: string | null }>(
      `select valor_comissao, status::text, alteracao_id from comissoes
        where agendamento_id = $1 or alteracao_id = $2
        order by created_at, valor_comissao`, [ag(2), alt2]);
    const nov = com.filter((_, i) => i < 2).reduce((s, c) => s + Number(c.valor_comissao), 0);
    expect(nov).toBe(40);
    expect(com.at(-1)).toMatchObject({ valor_comissao: '8.00', status: 'pendente' });
  });

  it('comissão original já paga: o ajuste do mês original sai pago e o do mês atual pendente', async () => {
    await fecharEmNovembro(3, 100);
    await admin(`update comissoes set status = 'pago' where agendamento_id = $1`, [ag(3)]);
    await como(P1);
    const [{ r }] = (await v3(3, 90, { pagamentos: [{ valor: 90, metodo: 'pix' }] })).rows;
    const ajustes = await admin<{ valor_comissao: string; status: string }>(
      `select valor_comissao, status::text from comissoes where alteracao_id = $1 order by created_at`, [r]);
    expect(ajustes).toEqual([{ valor_comissao: '4.00', status: 'pago' }, { valor_comissao: '-4.00', status: 'pendente' }]);
  });

  it('serviço extra incluído e retirado vira par de ajuste (receita e comissão)', async () => {
    await fecharEmNovembro(4, 100, [{ item_id: ex(1), tipo: 'servico', servico_id: SV, profissional_id: P2,
      quantidade: 1, valor_unit: 30, descricao: 'Esfoliação' }]);
    const [{ id: extraId }] = await admin<{ id: string }>(`select id from comanda_itens where comanda_id = $1`, [cmd(4)]);
    await como(P1);
    const [{ r }] = (await v3(4, 100, { itens: [], pagamentos: [{ valor: 100, metodo: 'pix' }] })).rows;
    const rec = await admin<{ valor: string; alvo_id: string }>(
      `select valor, alvo_id from receita_ajustes where alteracao_id = $1 order by data_ref`, [r]);
    expect(rec).toEqual([{ valor: '30.00', alvo_id: extraId }, { valor: '-30.00', alvo_id: extraId }]);
    const com = await admin<{ valor_comissao: string; profissional_id: string }>(
      `select valor_comissao, profissional_id from comissoes where alteracao_id = $1 order by created_at`, [r]);
    expect(com).toEqual([{ valor_comissao: '15.00', profissional_id: P2 }, { valor_comissao: '-15.00', profissional_id: P2 }]);
  });

  it('nada mudou: não grava alteração', async () => {
    await fecharEmNovembro(5, 100);
    await como(P1);
    const [{ r }] = (await v3(5, 100)).rows;
    expect(r).toBeNull();
    expect(await admin(`select count(*)::int n from comanda_alteracoes where comanda_id = $1`, [cmd(5)])).toEqual([{ n: 0 }]);
  });

  it('simular devolve o resumo e não grava nada', async () => {
    await fecharEmNovembro(6, 100);
    await como(P1);
    const e = await erro(() => v3(6, 150, {
      simular: true, pagamentos: [{ valor: 150, metodo: 'pix' }],
      atendimentos: [{ agendamento_id: ag(6), valor: 150, data_hora_inicio: '2026-12-03T13:00:00Z' }],
    }));
    expect(e.code).toBe('BM001');
    const resumo = JSON.parse(e.message);
    expect(resumo.total_antes).toBe(100);
    expect(resumo.total_depois).toBe(150);
    expect(resumo.mudancas.map((m: { tipo: string }) => m.tipo).sort()).toEqual(['data', 'valor']);
    expect(resumo.comissoes).toEqual([{ profissional_id: P1, nome: 'Ana', valor: 20 }]);
    expect(await admin(`select valor from agendamentos where id = $1`, [ag(6)])).toEqual([{ valor: '100.00' }]);
    expect(await admin(`select count(*)::int n from comanda_alteracoes where comanda_id = $1`, [cmd(6)])).toEqual([{ n: 0 }]);
  });

  it('funções internas não rodam fora da v3 e a v3 exige a permissão', async () => {
    await como(P1);
    expect((await erro(() => db.query('select public.comanda_estado_ajuste($1)', [cmd(1)]))).message)
      .toBe('Use a edição da comanda.');
    await como(P1, 'comanda.editar_fechada');
    expect((await erro(() => v3(1, 100))).message).toBe('Você não tem permissão para editar comanda fechada.');
  });

  it('o histórico só é lido por quem vê a comanda', async () => {
    await como(P1);
    const vis = await db.query<{ n: number }>(`select count(*)::int n from comanda_alteracoes where comanda_id = $1`, [cmd(1)]);
    expect(vis.rows[0].n).toBe(1);
  });
});

it('receita do mês atual soma os ajustes positivos', async () => {
  expect(await somaMes('receita_ajustes', mesAtual)).toBe(20 - 10 - 30);
});
