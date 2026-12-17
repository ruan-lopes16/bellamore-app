// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/**
 * Migration 110 (reabrir_comanda) em cima da cadeia 090 → 109, em PGlite (nada de banco real).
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
    insert into empresas (id, owner_id, nome) values ('${E}', '${DONA}', 'Bellamore');
    insert into users (id, nome, email) values ('${DONA}', 'Dona', 'd@x.com'), ('${P1}', 'P1', 'p1@x.com'),
      ('${P2}', 'P2', 'p2@x.com');
    insert into empresa_membros (empresa_id, user_id, percentual_comissao, role, ativo) values
      ('${E}', '${P1}', 40, 'profissional', true), ('${E}', '${P2}', 40, 'profissional', true);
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

const novoAg = (n: number, valor: number, prof = P1) =>
  admin(`insert into agendamentos (id, empresa_id, profissional_id, cliente_id, servico_id, valor, status)
    values ($1, $2, $3, $4, $5, $6, 'confirmado')`, [ag(n), E, prof, CL, SV, valor]);
const fechar = (n: number, valor: number, pagamentos: unknown[], extra: Record<string, unknown> = {}) =>
  db.query('select public.fechar_comanda($1::jsonb)', [JSON.stringify({
    comanda_id: cmd(n), empresa_id: E, cliente_id: CL, desconto: 0,
    atendimentos: [{ agendamento_id: ag(n), valor }], itens: [], pagamentos, ...extra,
  })]);
const reabrir = (n: number) => db.query('select public.reabrir_comanda($1, $2)', [E, cmd(n)]);
const saldo = async () => {
  await como(DONA);
  return Number((await db.query<{ s: string }>('select public.saldo_disponivel_cliente($1) as s', [CL])).rows[0].s);
};
const estoque = async () => Number((await admin<{ e: string }>('select estoque_atual e from produtos where id = $1', [PR]))[0].e);
const conta = async (tabela: string, onde: string, p: unknown[]) =>
  Number((await admin<{ n: string }>(`select count(*) n from ${tabela} where ${onde}`, p))[0].n);

describe('110 — reabrir comanda', () => {
  it('desfaz tudo: atendimento volta a confirmado, estoque, venda, saldo, comissões e pagamentos', async () => {
    await admin(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, metodo, pago_em)
      values ($1, $2, 'credito', 50, 'pix', now())`, [E, CL]);
    const saldoAntes = await saldo();
    await novoAg(1, 100);
    await como(P1);
    await fechar(1, 100, [{ valor: 30, metodo: 'saldo' }, { valor: 120, metodo: 'pix' }], {
      itens: [
        { tipo: 'produto', produto_id: PR, quantidade: 2, valor_unit: 15, descricao: 'Creme' },
        { tipo: 'servico', servico_id: SV, profissional_id: P1, quantidade: 1, valor_unit: 20, descricao: 'Extra' },
      ],
    });
    expect(await estoque()).toBe(8);
    expect(await saldo()).toBe(saldoAntes - 30);
    expect(await conta('comissoes', 'empresa_id = $1', [E])).toBeGreaterThan(0);

    await como(P1);
    await reabrir(1);

    expect(await admin(`select status::text, comanda_id, desconto_rateado from agendamentos where id = $1`, [ag(1)]))
      .toEqual([{ status: 'confirmado', comanda_id: null, desconto_rateado: '0.00' }]);
    expect(await conta('comandas', 'id = $1', [cmd(1)])).toBe(0);
    expect(await conta('pagamentos', 'comanda_id = $1', [cmd(1)])).toBe(0);
    expect(await conta('comissoes', 'empresa_id = $1', [E])).toBe(0);
    expect(await conta('vendas', `observacao = 'Via comanda'`, [])).toBe(0);
    expect(await estoque()).toBe(10);
    expect(await conta('estoque_movimentos', `tipo = 'entrada' and motivo = 'Estorno da comanda reaberta — Creme'`, [])).toBe(1);
    expect(await saldo()).toBe(saldoAntes);
  });

  it('o atendimento reaberto fecha de novo normalmente', async () => {
    await como(P1);
    await fechar(1, 100, [{ valor: 100, metodo: 'pix' }]);
    expect((await admin<{ s: string }>(`select status::text s from agendamentos where id = $1`, [ag(1)]))[0].s).toBe('concluido');
  });

  it('pacote vendido na comanda sai junto com a venda dele', async () => {
    await novoAg(2, 100);
    await como(P1);
    await fechar(2, 100, [{ valor: 400, metodo: 'pix' }], {
      itens: [{ tipo: 'pacote', pacote_id: PK, quantidade: 1, valor_unit: 300, descricao: 'Pacote 10' }],
    });
    expect(await conta('pacote_clientes', 'comanda_id = $1', [cmd(2)])).toBe(1);
    await como(P1);
    await reabrir(2);
    expect(await conta('pacote_clientes', 'pacote_id = $1', [PK])).toBe(0);
    expect(await conta('vendas', `observacao = 'Pacote(s) via comanda'`, [])).toBe(0);
  });

  it('recusa com comissão paga e não muda nada', async () => {
    await novoAg(3, 100);
    await como(P1);
    await fechar(3, 100, [{ valor: 100, metodo: 'pix' }]);
    await admin(`update comissoes set status = 'pago' where agendamento_id = $1`, [ag(3)]);
    await como(P1);
    expect(await erro(() => reabrir(3))).toBe('A comissão de um atendimento desta comanda já foi paga. Não é possível reabrir.');
    expect(await conta('comandas', 'id = $1', [cmd(3)])).toBe(1);
    expect(await conta('pagamentos', 'comanda_id = $1', [cmd(3)])).toBe(1);
  });

  it('recusa sem a permissão e comanda de outra profissional', async () => {
    await novoAg(4, 100);
    await como(P1);
    await fechar(4, 100, [{ valor: 100, metodo: 'pix' }]);
    await como(P1, 'comanda.editar_fechada');
    expect(await erro(() => reabrir(4))).toBe('Você não tem permissão para reabrir comanda fechada.');
    await como(P2, 'agenda.gerenciar_outras');
    expect(await erro(() => reabrir(4))).toMatch(/outra profissional/);
    await como(DONA);
    await reabrir(4);
    expect(await conta('comandas', 'id = $1', [cmd(4)])).toBe(0);
  });

  it('recusa quando o troco guardado como saldo já foi usado', async () => {
    await admin(`delete from saldo_movimentos where cliente_id = $1`, [CL]);
    await novoAg(5, 100);
    await como(P1);
    await fechar(5, 100, [{ valor: 120, metodo: 'dinheiro' }], { troco_para_saldo: true });
    await novoAg(6, 10);
    await como(P1);
    await fechar(6, 10, [{ valor: 10, metodo: 'saldo' }]);
    await como(P1);
    expect(await erro(() => reabrir(5))).toMatch(/O troco guardado desta comanda já foi usado/);
    expect(await conta('comandas', 'id = $1', [cmd(5)])).toBe(1);
    // Reabrindo antes a que usou, o troco volta inteiro e a primeira reabre.
    await como(P1);
    await reabrir(6);
    await como(P1);
    await reabrir(5);
    expect(await conta('saldo_movimentos', 'cliente_id = $1', [CL])).toBe(0);
  });
});
