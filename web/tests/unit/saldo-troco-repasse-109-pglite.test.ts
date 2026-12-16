// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { acrescimoRepasse } from '@shared/taxas-cartao';

/**
 * Migration 109 (troco como saldo, tipos de item que o saldo paga, repasse da taxa) em cima da 108.
 * Montagem igual à do teste da 108 (saldo-cliente-108-pglite): migrations 107 e 108 (saldo da cliente) em cima da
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
  await db.exec(migr('109_saldo_troco_repasse_taxa.sql'));
  await db.exec(migr('109_saldo_troco_repasse_taxa.sql')); // idempotente
}, 120_000);


const disponivel = async () => {
  await como(DONA);
  return Number((await db.query<{ s: string }>('select public.saldo_disponivel_cliente($1) as s', [CL])).rows[0].s);
};
const novoAg = (n: number, valor: number) =>
  admin(`insert into agendamentos (id, empresa_id, profissional_id, cliente_id, servico_id, valor, status)
    values ($1, $2, $3, $4, $5, $6, 'agendado')`, [ag(n), E, P1, CL, SV, valor]);
const fechar = (n: number, valor: number, pagamentos: unknown[], extra: Record<string, unknown> = {}) =>
  db.query('select public.fechar_comanda($1::jsonb)', [JSON.stringify({
    comanda_id: cmd(n), empresa_id: E, cliente_id: CL, desconto: 0,
    atendimentos: [{ agendamento_id: ag(n), valor }], itens: [], pagamentos, ...extra,
  })]);
const editar = (n: number, valor: number, pagamentos: unknown[], extra: Record<string, unknown> = {}) =>
  db.query('select public.editar_comanda_v2($1::jsonb)', [JSON.stringify({
    comanda_id: cmd(n), empresa_id: E, desconto: 0,
    atendimentos: [{ agendamento_id: ag(n), valor }], itens: [], pagamentos, ...extra,
  })]);
const trocoDaComanda = (n: number) => admin<{ valor: string; observacao: string; expira: boolean }>(
  `select valor, observacao, expira_em is not null as expira from saldo_movimentos
    where comanda_origem_id = $1 and tipo = 'credito'`, [cmd(n)]);
const credito = (valor: number) =>
  admin(`insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, metodo, pago_em)
    values ($1, $2, 'credito', $3, 'pix', now())`, [E, CL, valor]);

describe('109 — repasse da taxa', () => {
  it('acrescimo_repasse bate com o shared/ e o salão recebe cheio', async () => {
    for (const [valor, taxa] of [[220, 0.0499], [100, 0.0239], [0.01, 0.0559], [1234.56, 0.1], [100, 0.5]] as const) {
      const [r] = await admin<{ a: string }>('select public.acrescimo_repasse($1, $2) a', [valor, taxa]);
      expect(Number(r.a), `${valor} @ ${taxa}`).toBe(acrescimoRepasse(valor, taxa));
      expect(Math.round((valor + Number(r.a)) * (1 - taxa) * 100) / 100).toBeGreaterThanOrEqual(valor);
    }
    expect(Number((await admin<{ a: string }>('select public.acrescimo_repasse(100, null) a'))[0].a)).toBe(0);
  });

  it('fechar com repasse grava o acréscimo e o líquido cheio; sem repasse, como antes', async () => {
    await novoAg(1, 250);
    await como(P1);
    await fechar(1, 250, [
      { valor: 170, metodo: 'credito', bandeira: 'visa', parcelas: 3, taxa_perc: 0.0499, repassar_taxa: true },
      { valor: 80, metodo: 'debito', taxa_perc: 0.0239 },
    ]);
    const pags = await admin<Record<string, string | null>>(`select metodo, valor, valor_liquido, acrescimo_taxa
      from pagamentos where comanda_id = $1 order by metodo`, [cmd(1)]);
    expect(pags).toEqual([
      { metodo: 'credito', valor: '170.00', valor_liquido: '170.00', acrescimo_taxa: acrescimoRepasse(170, 0.0499).toFixed(2) },
      { metodo: 'debito', valor: '80.00', valor_liquido: '78.09', acrescimo_taxa: null },
    ]);
    const [c] = await admin<{ valor_total: string }>('select valor_total from comandas where id = $1', [cmd(1)]);
    expect(Number(c.valor_total)).toBe(250); // o acréscimo não entra no total (nem na comissão)
  });

  it('editar mantém o repasse e tirar a opção volta ao líquido com taxa', async () => {
    await como(P1);
    await editar(1, 250, [{ valor: 250, metodo: 'credito', parcelas: 1, taxa_perc: 0.0499 }]);
    expect(await admin(`select valor_liquido, acrescimo_taxa from pagamentos where comanda_id = $1`, [cmd(1)]))
      .toEqual([{ valor_liquido: '237.53', acrescimo_taxa: null }]);
    await editar(1, 250, [{ valor: 250, metodo: 'credito', parcelas: 1, taxa_perc: 0.0499, repassar_taxa: true }]);
    expect(await admin(`select valor_liquido, acrescimo_taxa from pagamentos where comanda_id = $1`, [cmd(1)]))
      .toEqual([{ valor_liquido: '250.01', acrescimo_taxa: acrescimoRepasse(250, 0.0499).toFixed(2) }]);
  });

  it('recusa fora do cartão com taxa e com a opção desligada', async () => {
    await novoAg(2, 100);
    await como(P1);
    expect(await erro(() => fechar(2, 100, [{ valor: 100, metodo: 'pix', repassar_taxa: true }])))
      .toBe('O repasse da taxa só vale para cartão com taxa cadastrada.');
    await admin(`update empresas set taxa_repasse_permitido = false where id = $1`, [E]);
    await como(P1);
    expect(await erro(() => fechar(2, 100, [{ valor: 100, metodo: 'debito', taxa_perc: 0.0239, repassar_taxa: true }])))
      .toBe('O repasse da taxa da maquininha está desligado nas Configurações.');
    await admin(`update empresas set taxa_repasse_permitido = true where id = $1`, [E]);
  });
});

describe('109 — troco guardado como saldo', () => {
  it('vira crédito da cliente com validade da configuração; sem a opção, nada entra', async () => {
    await admin(`update empresas set saldo_expira_ativo = true, saldo_validade_dias = 90 where id = $1`, [E]);
    const antes = await disponivel();
    await como(P1);
    await fechar(2, 100, [{ valor: 110, metodo: 'dinheiro' }], { troco_para_saldo: true });
    expect(await trocoDaComanda(2)).toEqual([{ valor: '10.00', observacao: 'Troco da comanda', expira: true }]);
    expect(await disponivel()).toBe(antes + 10);
    await novoAg(3, 50);
    await como(P1);
    await fechar(3, 50, [{ valor: 60, metodo: 'dinheiro' }]);
    expect(await trocoDaComanda(3)).toEqual([]);
    expect(await disponivel()).toBe(antes + 10);
  });

  it('recusa sem cliente e com a opção desligada', async () => {
    await novoAg(4, 50);
    await como(P1);
    expect(await erro(() => fechar(4, 50, [{ valor: 60, metodo: 'dinheiro' }], { troco_para_saldo: true, cliente_id: null })))
      .toBe('Para guardar o troco como saldo, escolha uma cliente cadastrada.');
    await admin(`update empresas set saldo_aceita_troco = false where id = $1`, [E]);
    await como(P1);
    expect(await erro(() => fechar(4, 50, [{ valor: 60, metodo: 'dinheiro' }], { troco_para_saldo: true })))
      .toBe('Guardar o troco como saldo está desligado nas Configurações.');
    await admin(`update empresas set saldo_aceita_troco = true where id = $1`, [E]);
  });

  it('editar acerta o crédito do troco: muda, tira e põe de novo', async () => {
    await como(P1);
    await editar(2, 100, [{ valor: 115, metodo: 'dinheiro' }], { troco_para_saldo: true });
    expect((await trocoDaComanda(2))[0].valor).toBe('15.00');
    await como(P1);
    await editar(2, 100, [{ valor: 115, metodo: 'dinheiro' }]);
    expect(await trocoDaComanda(2)).toEqual([]);
    await como(P1);
    await editar(2, 100, [{ valor: 110, metodo: 'dinheiro' }], { troco_para_saldo: true });
    expect((await trocoDaComanda(2))[0].valor).toBe('10.00');
  });

  it('não deixa o crédito do troco ficar menor que o já usado', async () => {
    // Zera o resto do saldo para o uso abaixo sair do troco (o crédito que vence antes vai primeiro).
    await admin(`delete from saldo_movimentos where tipo = 'credito' and comanda_origem_id is null and cliente_id = $1
      and not exists (select 1 from saldo_movimentos u where u.credito_id = saldo_movimentos.id)`, [CL]);
    await novoAg(5, 8);
    await como(P1);
    await fechar(5, 8, [{ valor: 8, metodo: 'saldo' }]);
    await como(P1);
    expect(await erro(() => editar(2, 100, [{ valor: 105, metodo: 'dinheiro' }], { troco_para_saldo: true })))
      .toBe('O troco guardado desta comanda já foi usado (R$ 8,00). O crédito não pode ficar menor que isso.');
    expect((await trocoDaComanda(2))[0].valor).toBe('10.00');
  });
});

describe('109 — o que o saldo paga', () => {
  it('saldo não vira troco nem paga tipo de item desligado', async () => {
    await credito(500);
    await novoAg(6, 100);
    await como(P1);
    expect(await erro(() => fechar(6, 100, [{ valor: 50, metodo: 'saldo' }, { valor: 100, metodo: 'pix' }])))
      .toBe('O valor pago com saldo passa do que falta pagar. Diminua o valor do saldo.');
    await admin(`update empresas set saldo_paga_servicos = false where id = $1`, [E]);
    await como(P1);
    expect(await erro(() => fechar(6, 100, [{ valor: 20, metodo: 'saldo' }, { valor: 80, metodo: 'pix' }])))
      .toBe('O saldo só pode pagar até R$ 0,00 nesta comanda (tipos de item liberados nas Configurações).');
    await admin(`update empresas set saldo_paga_servicos = true where id = $1`, [E]);
    await como(P1);
    const antes = await disponivel();
    await como(P1);
    await fechar(6, 100, [{ valor: 20, metodo: 'saldo' }, { valor: 80, metodo: 'pix' }]);
    expect(await disponivel()).toBe(antes - 20);
  });

  it('gestora com config.taxas muda as opções novas (saldo_* e taxa_*), não o nome', async () => {
    await admin(`insert into users (id, nome, email) values ($1, 'G', 'g@x.com') on conflict do nothing`, [id('a', 9)]);
    await admin(`insert into empresa_membros (empresa_id, user_id, percentual_comissao, role, ativo)
      values ($1, $2, 0, 'gestor', true) on conflict do nothing`, [E, id('a', 9)]);
    await como(id('a', 9));
    const r = await db.query(`update empresas set saldo_paga_produtos = false, saldo_aceita_troco = false,
      taxa_repasse_padrao = true where id = $1 returning id`, [E]);
    expect(r.rows).toHaveLength(1);
    expect(await erro(() => db.query(`update empresas set nome = 'X' where id = $1`, [E]))).toMatch(/Só a dona/);
  });
});
