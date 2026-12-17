# Reabrir comanda com ajustes no mês atual — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reabrir (editar) comanda fechada permitindo trocar o dia dos atendimentos e mudar valores, com a diferença de valor lançada no mês atual (faturamento e comissão) e histórico de alterações.

**Architecture:** Nova função `editar_comanda_v3` (security invoker) envolve a `editar_comanda_v2` (109, intacta): retrato antes → v2 → move datas → retrato depois → grava pares de ajuste (receita em `receita_ajustes`, comissão em `comissoes` com `alteracao_id`) e o histórico (`comanda_alteracoes`). Modo `simular` faz tudo e aborta com o resumo (SQLSTATE `BM001`), para a tela mostrar números exatos antes de confirmar. KPIs somam `receita_ajustes` por `data_ref`.

**Tech Stack:** PostgreSQL/Supabase (plpgsql, RLS), PGlite + Vitest (testes do banco), TypeScript compartilhado em `shared/`, Next.js (web), Expo/React Native (app).

**Spec:** `docs/superpowers/specs/2026-12-17-reabrir-comanda-ajustes-design.md`

## Global Constraints

- Textos da tela em português do Brasil; dinheiro sempre por `formatarMoeda` (`shared/moeda.ts`); datas em Brasília (`shared/periodos.ts`).
- Mês original não muda com mudança de valor; o mês atual recebe a diferença (receita e comissão). Troca de dia leva faturamento e comissão pendente para a nova data.
- Permissão: `comanda.editar_fechada`; as conferências de visibilidade da `editar_comanda_v2` continuam valendo.
- Migration `supabase/migrations/110_reabrir_comanda.sql` reescrita (a versão da #178 nunca foi aplicada), idempotente, aplicada depois da 109.
- Produto, pacote e quantidade continuam travados na edição.
- Web e app com o mesmo comportamento e os mesmos textos (constantes em `shared/`).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/110_reabrir_comanda.sql` (reescrito) | Tabelas `comanda_alteracoes` e `receita_ajustes`, colunas novas, funções `comanda_v3_guarda`, `comanda_estado_ajuste`, `comanda_mover_datas`, `comanda_registrar_ajustes`, `editar_comanda_v3` |
| `web/tests/unit/reabrir-comanda-110-pglite.test.ts` (reescrito) | Testes do banco |
| `shared/comanda-alteracoes.ts` (novo) | Tipos do resumo/histórico, `instanteBRT`, `linhasMudanca`, `linhasResumoAlteracao`, `simularEdicaoComanda`, `carregarAlteracoesComanda`, constantes de texto |
| `shared/comanda-gravacao.ts` | `PayloadAtendimento.data_hora_inicio`, `montarPayloadEdicao` com `datas`, `editarComandaNoBanco` chamando a v3 |
| `shared/comanda-reabrir.ts` | **Removido** (botão da #178) |
| `shared/kpis-financeiros.ts`, `shared/kpis-financeiros-consultas.ts`, `shared/relatorios.ts`, `shared/equipe-consultas.ts` | Receita de ajustes |
| `shared/comissoes.ts`, `shared/comissoes-consultas.ts` | Rótulo da comissão de ajuste |
| `web/app/(app)/comanda/page.tsx` | Dia e hora, resumo, histórico, "Fechada em"; sai o botão da #178 |
| `web/components/comanda/ResumoAlteracaoDialog.tsx`, `web/components/comanda/HistoricoAlteracoes.tsx` (novos) | Componentes web |
| `mobile/app/(empresa)/nova-comanda.tsx` | Idem no app; sai o botão da #178 |
| `mobile/components/comanda/ResumoAlteracaoModal.tsx`, `mobile/components/comanda/HistoricoAlteracoes.tsx` (novos) | Componentes do app |
| Detalhe do atendimento na agenda (web e app) | "Agendado em" e "Comanda fechada em" |
| `CLAUDE.md` | Decisão e problemas conhecidos |

---

### Task 1: Migration 110 — esquema e funções do banco

**Files:**
- Modify (reescrever inteiro): `supabase/migrations/110_reabrir_comanda.sql`
- Test (reescrever inteiro): `web/tests/unit/reabrir-comanda-110-pglite.test.ts`

**Interfaces:**
- Produces:
  - `public.editar_comanda_v3(p jsonb) returns uuid` — mesmo payload da `editar_comanda_v2` + `atendimentos[].data_hora_inicio` (ISO, opcional) + `simular` (boolean, opcional). Devolve o id da alteração ou `null` (nada mudou). Com `simular: true` aborta com SQLSTATE `BM001` e `message` = JSON `ResumoAlteracaoBanco`.
  - JSON `ResumoAlteracaoBanco`: `{ "mudancas": Mudanca[], "total_antes": number, "total_depois": number, "comissoes": [{ "profissional_id": uuid, "nome": text, "valor": number }] }`.
  - JSON `Mudanca`: `{ "tipo": "data", "alvo": "atendimento", "id", "descricao", "antes": timestamptz, "depois": timestamptz }` ou `{ "tipo": "valor", "alvo": "atendimento"|"extra", "id", "descricao", "antes": number, "depois": number }`.
  - Tabela `comanda_alteracoes(id, empresa_id, comanda_id, feita_por, feita_em, total_antes, total_depois, mudancas)`.
  - Tabela `receita_ajustes(id, empresa_id, comanda_id, alteracao_id, alvo_tipo, alvo_id, profissional_id, valor, data_ref, created_at)`.
  - `comissoes.alteracao_id`, `comissoes.ajuste_descricao`; `comandas.fechada_original_at`.

- [ ] **Step 1: Escrever o teste (falha)**

Reescrever `web/tests/unit/reabrir-comanda-110-pglite.test.ts`. O `beforeAll` é o do arquivo atual (cadeia 090 → 109, `atualizar_estoque` com entrada), mais as colunas de data que a fixture não tem e o `users.nome`:

```ts
// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/**
 * Migration 110 (editar_comanda_v3: troca de dia, ajustes no mês atual e histórico) em cima da
 * cadeia 090 → 109, em PGlite. Montagem igual à do teste da 109.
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
const cmd = (n: number) => id('c0', n);
const ag = (n: number) => id('ab', n);
const ex = (n: number) => id('ee', n);

let db: PGlite;

async function como(user: string, negar = '') {
  await db.exec(`reset role;
    select set_config('app.uid', '${user}', false);
    select set_config('app.negar', '${negar}', false);
    select set_config('app.ver_equipe', '1', false);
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
```

- [ ] **Step 2: Rodar e ver falhar**

Run (em `web/`): `npx vitest run tests/unit/reabrir-comanda-110-pglite.test.ts`
Expected: FAIL no `beforeAll` ou nos testes (`function public.editar_comanda_v3(jsonb) does not exist`).

- [ ] **Step 3: Escrever a migration**

Substituir todo o conteúdo de `supabase/migrations/110_reabrir_comanda.sql`:

```sql
-- 110_reabrir_comanda.sql
-- Reabrir (editar) comanda fechada com troca de dia e ajustes no mês atual (spec 2026-12-17).
-- editar_comanda_v3 = retrato antes → editar_comanda_v2 (109, intacta) → move datas → retrato
-- depois → pares de ajuste (receita_ajustes e comissoes.alteracao_id) + histórico (comanda_alteracoes).
--   - Mudança de valor: o mês do atendimento (ou do fechamento, para extra) fica com o valor de antes
--     (−diferença na data dele) e o mês atual recebe a diferença (+diferença agora). Comissão: os
--     triggers 075/085 continuam acertando a linha original; o par por profissional/percentual devolve
--     o mês dela (status igual ao da original) e lança a diferença agora (pendente).
--   - Troca de dia: atendimento anda com a mesma duração; comanda e comissões pendentes andam o mesmo
--     número de dias (Brasília); fechada_original_at guarda a hora real do 1º fechamento.
--   - simular = true: faz tudo e aborta com SQLSTATE BM001 e o resumo em JSON (nada fica gravado).
-- Substitui a versão da #178 (reabrir_comanda, que apagava tudo; nunca aplicada).
-- Idempotente. Aplicar depois da 109.
--
-- Rollback:
--   drop function if exists public.editar_comanda_v3(jsonb);
--   drop function if exists public.comanda_registrar_ajustes(uuid, jsonb, jsonb);
--   drop function if exists public.comanda_mover_datas(uuid, jsonb);
--   drop function if exists public.comanda_estado_ajuste(uuid);
--   drop function if exists public.comanda_v3_guarda(uuid);
--   delete from public.comissoes where alteracao_id is not null;
--   alter table public.comissoes drop constraint if exists comissoes_origem;
--   alter table public.comissoes add constraint comissoes_origem check (agendamento_id is not null or comanda_item_id is not null);
--   alter table public.comissoes drop column if exists alteracao_id, drop column if exists ajuste_descricao;
--   drop table if exists public.receita_ajustes; drop table if exists public.comanda_alteracoes;
--   alter table public.comandas drop column if exists fechada_original_at;
--   notify pgrst, 'reload schema';

drop function if exists public.reabrir_comanda(uuid, uuid);

-- ── Esquema ──────────────────────────────────────────────────
alter table public.comandas add column if not exists fechada_original_at timestamptz;

create table if not exists public.comanda_alteracoes (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  comanda_id   uuid not null references public.comandas(id) on delete cascade,
  feita_por    uuid references public.users(id) on delete set null,
  feita_em     timestamptz not null default now(),
  total_antes  numeric(10,2) not null,
  total_depois numeric(10,2) not null,
  mudancas     jsonb not null default '[]'::jsonb
);
create index if not exists comanda_alteracoes_comanda_idx on public.comanda_alteracoes (comanda_id, feita_em);
alter table public.comanda_alteracoes enable row level security;
drop policy if exists "comanda_alteracoes: ve quem ve a comanda" on public.comanda_alteracoes;
create policy "comanda_alteracoes: ve quem ve a comanda" on public.comanda_alteracoes for select
  using (exists (select 1 from public.comandas c where c.id = comanda_alteracoes.comanda_id));
grant select on public.comanda_alteracoes to authenticated;

create table if not exists public.receita_ajustes (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  comanda_id      uuid references public.comandas(id) on delete set null,
  alteracao_id    uuid not null references public.comanda_alteracoes(id) on delete cascade,
  alvo_tipo       text not null check (alvo_tipo in ('atendimento', 'extra')),
  alvo_id         uuid not null,
  profissional_id uuid,
  valor           numeric(10,2) not null check (valor <> 0),
  data_ref        timestamptz not null,
  created_at      timestamptz not null default now()
);
create index if not exists receita_ajustes_empresa_data_idx on public.receita_ajustes (empresa_id, data_ref);
alter table public.receita_ajustes enable row level security;
drop policy if exists "receita_ajustes: ver" on public.receita_ajustes;
create policy "receita_ajustes: ver" on public.receita_ajustes for select
  using (empresa_id in (select minha_empresas())
         and (profissional_id = auth.uid()
              or tem_permissao(empresa_id, 'financeiro.ver')
              or tem_permissao(empresa_id, 'comissoes.ver_todas')));
grant select on public.receita_ajustes to authenticated;

alter table public.comissoes
  add column if not exists alteracao_id uuid references public.comanda_alteracoes(id) on delete cascade,
  add column if not exists ajuste_descricao text;
alter table public.comissoes drop constraint if exists comissoes_origem;
alter table public.comissoes add constraint comissoes_origem
  check (agendamento_id is not null or comanda_item_id is not null or alteracao_id is not null);

-- ── Funções internas (só dentro da editar_comanda_v3) ───────────
/** Recusa fora da v3: a chave app.comanda_v3 (local à transação) tem o id da comanda. */
create or replace function public.comanda_v3_guarda(p_comanda uuid)
returns void language plpgsql stable set search_path = public as $$
begin
  if coalesce(current_setting('app.comanda_v3', true), '') <> coalesce(p_comanda::text, '-') then
    raise exception 'Use a edição da comanda.' using errcode = '42501';
  end if;
end;
$$;

/**
 * Retrato da comanda: datas dos atendimentos, receita por atendimento/extra (líquida do desconto
 * rateado; sessão de pacote = 0) e comissões (sem as de ajuste) por alvo/profissional/percentual.
 */
create or replace function public.comanda_estado_ajuste(p_comanda uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
begin
  perform public.comanda_v3_guarda(p_comanda);
  select jsonb_build_object(
    'fechada_at', c.fechada_at,
    'total', round(c.valor_total - coalesce(c.desconto, 0), 2),
    'datas', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.data_hora_inicio,
                                          'descricao', coalesce(s.nome, 'Atendimento')) order by a.id)
        from agendamentos a left join servicos s on s.id = a.servico_id
       where a.comanda_id = p_comanda), '[]'::jsonb),
    'receita', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.alvo_tipo, x.alvo_id) from (
        select 'atendimento'::text as alvo_tipo, a.id as alvo_id, a.profissional_id,
               coalesce(s.nome, 'Atendimento') as descricao, a.data_hora_inicio as data,
               case when a.pacote_cliente_id is null
                    then round(a.valor - coalesce(a.desconto_rateado, 0), 2) else 0 end as valor
          from agendamentos a left join servicos s on s.id = a.servico_id
         where a.comanda_id = p_comanda
        union all
        select 'extra', ci.id, ci.profissional_id, ci.descricao, c.fechada_at,
               round(round(ci.valor_unit * ci.quantidade, 2) - coalesce(ci.desconto_rateado, 0), 2)
          from comanda_itens ci
         where ci.comanda_id = p_comanda and ci.tipo = 'servico') x), '[]'::jsonb),
    'comissao', coalesce((
      select jsonb_agg(to_jsonb(y) order by y.alvo_tipo, y.alvo_id, y.profissional_id) from (
        select case when cm.agendamento_id is not null then 'atendimento' else 'extra' end as alvo_tipo,
               coalesce(cm.agendamento_id, cm.comanda_item_id) as alvo_id,
               cm.profissional_id, cm.percentual,
               sum(cm.valor_servico) as base,
               min(cm.created_at) as data,
               bool_and(cm.status::text = 'pago') as pago
          from comissoes cm
         where cm.alteracao_id is null
           and (cm.agendamento_id in (select a.id from agendamentos a where a.comanda_id = p_comanda)
                or cm.comanda_item_id in (select ci.id from comanda_itens ci where ci.comanda_id = p_comanda))
         group by 1, 2, 3, 4) y), '[]'::jsonb))
    into v
    from comandas c where c.id = p_comanda;
  return v;
end;
$$;

/** Troca de dia: `p_ats` = atendimentos do payload; só os com `data_hora_inicio` diferente andam. */
create or replace function public.comanda_mover_datas(p_comanda uuid, p_ats jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r            record;
  v_novo       timestamptz;
  v_dias       int;
  v_min_antes  timestamptz;
  v_min_depois timestamptz;
  v_mudou      boolean := false;
begin
  perform public.comanda_v3_guarda(p_comanda);
  select min(a.data_hora_inicio) into v_min_antes from agendamentos a where a.comanda_id = p_comanda;
  for r in
    select a.id, a.data_hora_inicio, a.data_hora_fim, x.j->>'data_hora_inicio' as novo
      from jsonb_array_elements(coalesce(p_ats, '[]'::jsonb)) as x(j)
      join agendamentos a on a.id = nullif(x.j->>'agendamento_id', '')::uuid and a.comanda_id = p_comanda
     where nullif(x.j->>'data_hora_inicio', '') is not null
     order by a.id
     for update of a
  loop
    v_novo := r.novo::timestamptz;
    continue when v_novo = r.data_hora_inicio;
    update agendamentos
       set data_hora_inicio = v_novo,
           data_hora_fim = v_novo + (r.data_hora_fim - r.data_hora_inicio)
     where id = r.id;
    v_dias := (v_novo at time zone 'America/Sao_Paulo')::date - (r.data_hora_inicio at time zone 'America/Sao_Paulo')::date;
    if v_dias <> 0 then
      update comissoes set created_at = created_at + make_interval(days => v_dias)
       where agendamento_id = r.id and status::text = 'pendente' and alteracao_id is null;
    end if;
    v_mudou := true;
  end loop;
  if not v_mudou then
    return;
  end if;

  select min(a.data_hora_inicio) into v_min_depois from agendamentos a where a.comanda_id = p_comanda;
  v_dias := (v_min_depois at time zone 'America/Sao_Paulo')::date - (v_min_antes at time zone 'America/Sao_Paulo')::date;
  if v_dias <> 0 then
    update comandas
       set fechada_original_at = coalesce(fechada_original_at, fechada_at),
           fechada_at = fechada_at + make_interval(days => v_dias)
     where id = p_comanda;
    update comissoes set created_at = created_at + make_interval(days => v_dias)
     where comanda_item_id in (select ci.id from comanda_itens ci where ci.comanda_id = p_comanda)
       and status::text = 'pendente' and alteracao_id is null;
  end if;
end;
$$;

/** Compara os retratos, grava o histórico e os pares de ajuste. Devolve o id da alteração ou null. */
create or replace function public.comanda_registrar_ajustes(p_comanda uuid, p_antes jsonb, p_depois jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_emp    uuid;
  v_alt    uuid;
  v_mud    jsonb := '[]'::jsonb;
  v_rec    jsonb := '[]'::jsonb;
  v_agora  timestamptz := now();
  v_rotulo text;
  r        record;
begin
  perform public.comanda_v3_guarda(p_comanda);
  select empresa_id into v_emp from comandas where id = p_comanda;
  v_rotulo := 'Ajuste da comanda de ' || to_char(
    coalesce((p_antes->>'fechada_at')::timestamptz, v_agora) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY');

  -- Datas
  select coalesce(jsonb_agg(jsonb_build_object('tipo', 'data', 'alvo', 'atendimento', 'id', d.id,
           'descricao', d.descricao, 'antes', a.inicio, 'depois', d.inicio) order by d.id), '[]'::jsonb)
    into v_mud
    from jsonb_to_recordset(p_depois->'datas') as d(id uuid, inicio timestamptz, descricao text)
    join jsonb_to_recordset(p_antes->'datas') as a(id uuid, inicio timestamptz) on a.id = d.id
   where a.inicio is distinct from d.inicio;

  -- Valores (receita)
  for r in
    with a as (select * from jsonb_to_recordset(p_antes->'receita')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, descricao text, data timestamptz, valor numeric)),
         d as (select * from jsonb_to_recordset(p_depois->'receita')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, descricao text, data timestamptz, valor numeric))
    select coalesce(d.alvo_tipo, a.alvo_tipo) as alvo_tipo, coalesce(d.alvo_id, a.alvo_id) as alvo_id,
           coalesce(d.profissional_id, a.profissional_id) as profissional_id,
           coalesce(d.descricao, a.descricao) as descricao, coalesce(d.data, a.data) as data,
           coalesce(a.valor, 0) as antes, coalesce(d.valor, 0) as depois
      from a full join d on d.alvo_tipo = a.alvo_tipo and d.alvo_id = a.alvo_id
     where abs(coalesce(d.valor, 0) - coalesce(a.valor, 0)) >= 0.005
     order by 1, 2
  loop
    v_mud := v_mud || jsonb_build_array(jsonb_build_object('tipo', 'valor', 'alvo', r.alvo_tipo, 'id', r.alvo_id,
               'descricao', r.descricao, 'antes', r.antes, 'depois', r.depois));
    v_rec := v_rec || jsonb_build_array(to_jsonb(r));
  end loop;

  if jsonb_array_length(v_mud) = 0 then
    return null;
  end if;

  insert into comanda_alteracoes (empresa_id, comanda_id, feita_por, feita_em, total_antes, total_depois, mudancas)
  values (v_emp, p_comanda, auth.uid(), v_agora,
          coalesce((p_antes->>'total')::numeric, 0), coalesce((p_depois->>'total')::numeric, 0), v_mud)
  returning id into v_alt;

  -- Receita: −d na data do alvo (o mês dele volta ao valor de antes), +d agora.
  insert into receita_ajustes (empresa_id, comanda_id, alteracao_id, alvo_tipo, alvo_id, profissional_id, valor, data_ref)
  select v_emp, p_comanda, v_alt, x.alvo_tipo, x.alvo_id, x.profissional_id, s.valor, s.data_ref
    from jsonb_to_recordset(v_rec) as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, data timestamptz, antes numeric, depois numeric)
    cross join lateral (values (round(x.antes - x.depois, 2), x.data), (round(x.depois - x.antes, 2), v_agora)) as s(valor, data_ref);

  -- Comissão: par por alvo/profissional/percentual em que a base mudou.
  for r in
    with a as (select * from jsonb_to_recordset(p_antes->'comissao')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, percentual numeric, base numeric, data timestamptz, pago boolean)),
         d as (select * from jsonb_to_recordset(p_depois->'comissao')
                 as x(alvo_tipo text, alvo_id uuid, profissional_id uuid, percentual numeric, base numeric, data timestamptz, pago boolean))
    select coalesce(d.profissional_id, a.profissional_id) as profissional_id,
           coalesce(d.percentual, a.percentual) as percentual,
           coalesce(d.data, a.data) as data,
           coalesce(a.pago, false) as pago,
           round(coalesce(d.base, 0) - coalesce(a.base, 0), 2) as dif
      from a full join d
        on d.alvo_tipo = a.alvo_tipo and d.alvo_id = a.alvo_id
       and d.profissional_id = a.profissional_id and d.percentual = a.percentual
     where abs(coalesce(d.base, 0) - coalesce(a.base, 0)) >= 0.005
  loop
    insert into comissoes (empresa_id, profissional_id, valor_servico, percentual, status, created_at, alteracao_id, ajuste_descricao)
    values (v_emp, r.profissional_id, -r.dif, r.percentual,
            (case when r.pago then 'pago' else 'pendente' end)::comissao_status, r.data, v_alt, v_rotulo),
           (v_emp, r.profissional_id, r.dif, r.percentual, 'pendente'::comissao_status, v_agora, v_alt, v_rotulo);
  end loop;

  return v_alt;
end;
$$;

-- ── Função chamada pela tela ─────────────────────────────────
create or replace function public.editar_comanda_v3(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_empresa uuid;
  v_comanda uuid;
  v_antes   jsonb;
  v_depois  jsonb;
  v_alt     uuid;
  v_resumo  jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Dados da comanda inválidos.';
  end if;
  v_empresa := nullif(p->>'empresa_id', '')::uuid;
  v_comanda := nullif(p->>'comanda_id', '')::uuid;
  if v_empresa is null or v_comanda is null then
    raise exception 'Dados da comanda inválidos.';
  end if;
  if not tem_permissao(v_empresa, 'comanda.editar_fechada') then
    raise exception 'Você não tem permissão para editar comanda fechada.' using errcode = '42501';
  end if;
  -- A v2 repete todas as conferências (visibilidade, status, empresa) antes de gravar.
  perform pg_advisory_xact_lock(hashtextextended('comanda_v3:' || v_comanda::text, 0));
  perform set_config('app.comanda_v3', v_comanda::text, true);

  v_antes := public.comanda_estado_ajuste(v_comanda);
  if v_antes is null then
    raise exception 'Comanda não encontrada.';
  end if;
  perform public.editar_comanda_v2(p);
  perform public.comanda_mover_datas(v_comanda, p->'atendimentos');
  v_depois := public.comanda_estado_ajuste(v_comanda);
  v_alt := public.comanda_registrar_ajustes(v_comanda, v_antes, v_depois);

  if coalesce((p->>'simular')::boolean, false) then
    select jsonb_build_object(
      'mudancas', coalesce((select ca.mudancas from public.comanda_alteracoes ca where ca.id = v_alt), '[]'::jsonb),
      'total_antes', coalesce((v_antes->>'total')::numeric, 0),
      'total_depois', coalesce((v_depois->>'total')::numeric, 0),
      'comissoes', coalesce((
        select jsonb_agg(jsonb_build_object('profissional_id', x.profissional_id, 'nome', x.nome, 'valor', x.valor)
                         order by x.nome)
          from (select cm.profissional_id, coalesce(u.nome, 'Profissional') as nome, sum(cm.valor_comissao) as valor
                  from public.comissoes cm left join public.users u on u.id = cm.profissional_id
                 where cm.alteracao_id = v_alt and cm.status::text = 'pendente' and cm.valor_comissao <> 0
                   and cm.created_at >= now()
                 group by cm.profissional_id, u.nome) x), '[]'::jsonb))
      into v_resumo;
    raise exception '%', v_resumo::text using errcode = 'BM001';
  end if;

  perform set_config('app.comanda_v3', '', true);
  return v_alt;
end;
$$;

revoke all on function public.comanda_v3_guarda(uuid) from public, anon;
revoke all on function public.comanda_estado_ajuste(uuid) from public, anon;
revoke all on function public.comanda_mover_datas(uuid, jsonb) from public, anon;
revoke all on function public.comanda_registrar_ajustes(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.editar_comanda_v3(jsonb) from public, anon;
grant execute on function public.comanda_v3_guarda(uuid) to authenticated;
grant execute on function public.comanda_estado_ajuste(uuid) to authenticated;
grant execute on function public.comanda_mover_datas(uuid, jsonb) to authenticated;
grant execute on function public.comanda_registrar_ajustes(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.editar_comanda_v3(jsonb) to authenticated;

notify pgrst, 'reload schema';
```

Nota para o implementador: o filtro `cm.created_at >= now()` do resumo pega só a perna "agora" (o `now()` é o mesmo instante da transação inteira). Se algum teste mostrar o `users` invisível ao `authenticated` na fixture, a linha `grant select on users to authenticated` do `beforeAll` já cobre.

- [ ] **Step 4: Rodar os testes até passar**

Run (em `web/`): `npx vitest run tests/unit/reabrir-comanda-110-pglite.test.ts`
Expected: PASS (9 testes). Se um número não bater, corrigir a função (não o teste), a não ser que a conta do teste esteja errada — nesse caso registrar no commit o porquê.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/110_reabrir_comanda.sql web/tests/unit/reabrir-comanda-110-pglite.test.ts
git commit -m "feat(comanda): editar_comanda_v3 com troca de dia, ajustes no mês atual e histórico (110)"
```

---

### Task 2: `shared/` — payload com datas, simulação, resumo e histórico

**Files:**
- Create: `shared/comanda-alteracoes.ts`
- Modify: `shared/comanda-gravacao.ts` (tipos `PayloadAtendimento`, `EstadoEdicaoComanda`, `montarPayloadEdicao`, `editarComandaNoBanco`)
- Delete: `shared/comanda-reabrir.ts`
- Test: `web/tests/unit/comanda-alteracoes.test.ts`

**Interfaces:**
- Consumes: `editar_comanda_v3` e o JSON `ResumoAlteracaoBanco` da Task 1.
- Produces:
  - `type Mudanca`, `type ResumoAlteracao = { mudancas: Mudanca[]; totalAntes: number; totalDepois: number; comissoes: { profissionalId: string; nome: string; valor: number }[] }`
  - `type AlteracaoComanda = { id: string; feitaEm: string; autor: string; totalAntes: number; totalDepois: number; mudancas: Mudanca[] }`
  - `instanteBRT(dia: string, hora: string): string` — `'2026-12-02', '10:00'` → `'2026-12-02T10:00:00-03:00'`
  - `linhasMudanca(m: Mudanca): string`
  - `linhasResumoAlteracao(r: ResumoAlteracao, agoraIso: string): string[]`
  - `simularEdicaoComanda(db: ClienteDbRpc, payload: PayloadEdicao): Promise<ResumoAlteracao | null>` — `null` = banco sem a 110
  - `carregarAlteracoesComanda(db: ClienteDb, comandaId: string): Promise<AlteracaoComanda[]>`
  - Constantes: `TITULO_RESUMO_ALTERACAO = 'Confirmar alterações?'`, `ROTULO_CONFIRMAR_ALTERACAO = 'Confirmar'`, `TITULO_HISTORICO = 'Alterações'`, `MSG_DATA_SEM_110 = 'Para trocar o dia de uma comanda fechada, o banco precisa da atualização 110.'`, `ROTULO_DIA_HORA = 'Dia e hora'`
  - `PayloadAtendimento.data_hora_inicio?: string`; `EstadoEdicaoComanda.datas?: Record<string, string>` (agendamentoId → ISO, só os que mudaram); `PayloadEdicao.simular?: true`
  - `editarComandaNoBanco` chama `editar_comanda_v3`; sem a v3 (`PGRST202`): com data trocada lança `ErroGravacaoComanda(MSG_DATA_SEM_110, 'PGRST202', false)`, senão cai na v2 como hoje.

- [ ] **Step 1: Escrever o teste (falha)**

`web/tests/unit/comanda-alteracoes.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  instanteBRT, linhasMudanca, linhasResumoAlteracao, simularEdicaoComanda, carregarAlteracoesComanda,
  type ResumoAlteracao,
} from '@shared/comanda-alteracoes';
import { montarPayloadEdicao, editarComandaNoBanco, ErroGravacaoComanda } from '@shared/comanda-gravacao';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

describe('comanda-alteracoes', () => {
  it('instanteBRT monta o instante de Brasília', () => {
    expect(instanteBRT('2026-12-02', '10:00')).toBe('2026-12-02T10:00:00-03:00');
  });

  it('linhasMudanca descreve data e valor', () => {
    expect(linhasMudanca({ tipo: 'data', alvo: 'atendimento', id: 'a', descricao: 'Drenagem',
      antes: '2026-11-28T13:00:00Z', depois: '2026-12-02T13:00:00Z' }))
      .toBe('Drenagem: 28/11 às 10:00 → 02/12 às 10:00');
    expect(linhasMudanca({ tipo: 'valor', alvo: 'atendimento', id: 'a', descricao: 'Drenagem', antes: 100, depois: 120 }))
      .toBe('Drenagem: R$ 100,00 → R$ 120,00 (+R$ 20,00)');
    expect(linhasMudanca({ tipo: 'valor', alvo: 'extra', id: 'x', descricao: 'Esfoliação', antes: 30, depois: 0 }))
      .toBe('Esfoliação (extra): R$ 30,00 → R$ 0,00 (-R$ 30,00)');
  });

  it('linhasResumoAlteracao inclui comissão por profissional com o mês e o total', () => {
    const r: ResumoAlteracao = {
      mudancas: [{ tipo: 'valor', alvo: 'atendimento', id: 'a', descricao: 'Drenagem', antes: 100, depois: 120 }],
      totalAntes: 100, totalDepois: 120,
      comissoes: [{ profissionalId: 'p', nome: 'Ana', valor: 8 }, { profissionalId: 'q', nome: 'Bia', valor: -15 }],
    };
    expect(linhasResumoAlteracao(r, '2026-12-17T15:00:00Z')).toEqual([
      'Drenagem: R$ 100,00 → R$ 120,00 (+R$ 20,00)',
      'Comissão de Ana: +R$ 8,00 em Dezembro 2026',
      'Comissão de Bia: -R$ 15,00 em Dezembro 2026',
      'Total da comanda: R$ 100,00 → R$ 120,00',
    ]);
  });

  it('simularEdicaoComanda lê o resumo do erro BM001 e devolve null sem a 110', async () => {
    const resumo = { mudancas: [], total_antes: 100, total_depois: 100, comissoes: [] };
    const db = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'BM001', message: JSON.stringify(resumo) } }) };
    expect(await simularEdicaoComanda(db, { comanda_id: 'c', empresa_id: 'e', desconto: 0, atendimentos: [], itens: [], pagamentos: [] }))
      .toEqual({ mudancas: [], totalAntes: 100, totalDepois: 100, comissoes: [] });
    expect(db.rpc).toHaveBeenCalledWith('editar_comanda_v3', { p: expect.objectContaining({ simular: true }) });
    const sem = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } }) };
    expect(await simularEdicaoComanda(sem, { comanda_id: 'c', empresa_id: 'e', desconto: 0, atendimentos: [], itens: [], pagamentos: [] }))
      .toBeNull();
  });

  it('montarPayloadEdicao manda data_hora_inicio só dos atendimentos com dia trocado', () => {
    const p = montarPayloadEdicao({
      comandaId: 'c', empresaId: 'e', desconto: 0, pacoteLinks: null, splits: [], config: null,
      itens: [{ uid: '1', tipo: 'agendamento', agendamento_id: 'a1', descricao: 'Drenagem', valor: 100, quantidade: 1 }],
      datas: { a1: '2026-12-02T10:00:00-03:00' },
    } as never);
    expect(p.atendimentos).toEqual([{ agendamento_id: 'a1', valor: 100, data_hora_inicio: '2026-12-02T10:00:00-03:00' }]);
  });

  it('editarComandaNoBanco usa a v3 e recusa troca de dia sem a 110', async () => {
    const ok = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
    const base = { comanda_id: 'c', empresa_id: 'e', desconto: 0, itens: [], pagamentos: [] };
    await editarComandaNoBanco(ok, { ...base, atendimentos: [{ agendamento_id: 'a', valor: 1 }] });
    expect(ok.rpc).toHaveBeenCalledWith('editar_comanda_v3', expect.anything());
    const sem = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } }) };
    await expect(editarComandaNoBanco(sem, { ...base, atendimentos: [{ agendamento_id: 'a', valor: 1, data_hora_inicio: 'x' }] }))
      .rejects.toBeInstanceOf(ErroGravacaoComanda);
  });

  it('carregarAlteracoesComanda normaliza o histórico', async () => {
    const linhas = [{ id: 'h', feita_em: '2026-12-17T15:00:00Z', total_antes: '100.00', total_depois: '120.00',
      mudancas: [], autor: { nome: 'Dona' } }];
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'order']) q[k] = vi.fn(() => q);
    (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: linhas, error: null });
    const db = { from: vi.fn(() => q) };
    expect(await carregarAlteracoesComanda(db as never, 'c')).toEqual([
      { id: 'h', feitaEm: '2026-12-17T15:00:00Z', autor: 'Dona', totalAntes: 100, totalDepois: 120, mudancas: [] },
    ]);
  });

  it('o botão da #178 saiu', () => {
    expect(existsSync(join(process.cwd(), '..', 'shared', 'comanda-reabrir.ts'))).toBe(false);
  });
});
```

Antes de rodar, conferir em `shared/comanda-gravacao.ts` o nome exato dos campos de `EstadoEdicaoComanda` e de `ItemComandaTela` (`uid`, `tipo`, `agendamento_id`, …) e ajustar o objeto do teste `montarPayloadEdicao` para o formato real (ele usa `as never` só para não repetir todos os campos opcionais).

- [ ] **Step 2: Rodar e ver falhar**

Run (em `web/`): `npx vitest run tests/unit/comanda-alteracoes.test.ts`
Expected: FAIL (`Cannot find module '@shared/comanda-alteracoes'`).

- [ ] **Step 3: Implementar `shared/comanda-alteracoes.ts`**

```ts
/**
 * Reabertura de comanda fechada (migration 110, spec 2026-12-17): resumo das mudanças antes de
 * gravar (simulação no banco, números exatos), histórico de alterações e textos comuns a web e app.
 */
import type { ClienteDb } from './kpis-financeiros-consultas';
import { formatarMoeda } from './moeda';
import { chaveMesBRT, rotuloDataHoraBRT, rotuloMesAno } from './periodos';
import { mensagemErroBanco } from './erros';
import type { ClienteDbRpc, PayloadEdicao } from './comanda-gravacao';

export type Mudanca =
  | { tipo: 'data'; alvo: 'atendimento'; id: string; descricao: string; antes: string; depois: string }
  | { tipo: 'valor'; alvo: 'atendimento' | 'extra'; id: string; descricao: string; antes: number; depois: number };

export type ResumoAlteracao = {
  mudancas: Mudanca[];
  totalAntes: number;
  totalDepois: number;
  comissoes: { profissionalId: string; nome: string; valor: number }[];
};

export type AlteracaoComanda = {
  id: string; feitaEm: string; autor: string; totalAntes: number; totalDepois: number; mudancas: Mudanca[];
};

export const TITULO_RESUMO_ALTERACAO = 'Confirmar alterações?';
export const ROTULO_CONFIRMAR_ALTERACAO = 'Confirmar';
export const TITULO_HISTORICO = 'Alterações';
export const ROTULO_DIA_HORA = 'Dia e hora';
export const MSG_DATA_SEM_110 = 'Para trocar o dia de uma comanda fechada, o banco precisa da atualização 110.';

/** Instante ISO de um dia 'yyyy-MM-dd' e hora 'HH:mm' de Brasília. */
export function instanteBRT(dia: string, hora: string): string {
  return `${dia}T${hora}:00-03:00`;
}

const sinal = (v: number) => (v > 0 ? `+${formatarMoeda(v)}` : formatarMoeda(v));

/** Uma linha do resumo/histórico. */
export function linhasMudanca(m: Mudanca): string {
  const nome = m.alvo === 'extra' ? `${m.descricao} (extra)` : m.descricao;
  if (m.tipo === 'data') return `${nome}: ${rotuloDataHoraBRT(m.antes)} → ${rotuloDataHoraBRT(m.depois)}`;
  const dif = Math.round((m.depois - m.antes) * 100) / 100;
  return `${nome}: ${formatarMoeda(m.antes)} → ${formatarMoeda(m.depois)} (${sinal(dif)})`;
}

/** Linhas do resumo antes de gravar: mudanças, comissão por profissional (no mês atual) e total. */
export function linhasResumoAlteracao(r: ResumoAlteracao, agoraIso: string): string[] {
  const mes = rotuloMesAno(chaveMesBRT(agoraIso));
  return [
    ...r.mudancas.map(linhasMudanca),
    ...r.comissoes.map(c => `Comissão de ${c.nome}: ${sinal(c.valor)} em ${mes}`),
    ...(r.totalAntes !== r.totalDepois ? [`Total da comanda: ${formatarMoeda(r.totalAntes)} → ${formatarMoeda(r.totalDepois)}`] : []),
  ];
}

type ResumoBanco = { mudancas?: Mudanca[]; total_antes?: number; total_depois?: number;
  comissoes?: { profissional_id: string; nome: string; valor: number }[] };

/**
 * Simula a gravação (`editar_comanda_v3` com `simular`): o banco faz tudo, devolve o resumo no
 * erro BM001 e desfaz. `null` = banco sem a 110. Outro erro lança a mensagem pronta para a tela.
 */
export async function simularEdicaoComanda(db: ClienteDbRpc, payload: PayloadEdicao): Promise<ResumoAlteracao | null> {
  const { error } = await db.rpc('editar_comanda_v3', { p: { ...payload, simular: true } });
  if (error?.code === 'PGRST202') return null;
  if (error?.code !== 'BM001') {
    throw new Error(error ? (error.code === 'P0001' || error.code === '42501' ? error.message ?? '' : mensagemErroBanco(error, 'conferir as alterações'))
      : 'Não foi possível conferir as alterações.');
  }
  const r = JSON.parse(error.message ?? '{}') as ResumoBanco;
  return {
    mudancas: r.mudancas ?? [],
    totalAntes: Number(r.total_antes ?? 0),
    totalDepois: Number(r.total_depois ?? 0),
    comissoes: (r.comissoes ?? []).map(c => ({ profissionalId: c.profissional_id, nome: c.nome, valor: Number(c.valor) })),
  };
}

/** Histórico da comanda, mais recente primeiro. Banco sem a 110 → lista vazia. */
export async function carregarAlteracoesComanda(db: ClienteDb, comandaId: string): Promise<AlteracaoComanda[]> {
  const { data, error } = await db.from('comanda_alteracoes')
    .select('id, feita_em, total_antes, total_depois, mudancas, autor:users!comanda_alteracoes_feita_por_fkey(nome)')
    .eq('comanda_id', comandaId)
    .order('feita_em', { ascending: false });
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw new Error(mensagemErroBanco(error, 'carregar as alterações da comanda'));
  }
  return ((data ?? []) as { id: string; feita_em: string; total_antes: string | number; total_depois: string | number;
    mudancas: Mudanca[] | null; autor: { nome: string | null } | null }[]).map(x => ({
    id: x.id, feitaEm: x.feita_em, autor: x.autor?.nome || '—',
    totalAntes: Number(x.total_antes), totalDepois: Number(x.total_depois), mudancas: x.mudancas ?? [],
  }));
}
```

Conferir que `ClienteDbRpc` é exportado de `shared/comanda-gravacao.ts` (se não for, exportá-lo) e que o tipo de `ClienteDb.from(...)` aceita a cadeia `select/eq/order` (é o mesmo usado em `shared/comissoes-consultas.ts`).

- [ ] **Step 4: Ajustar `shared/comanda-gravacao.ts`**

```ts
export type PayloadAtendimento = {
  agendamento_id: string; valor?: number; linhas?: PayloadLinha[]; pacote_cliente_id?: string | null;
  /** 110: novo início (ISO) quando o dia/hora do atendimento foi trocado na reabertura. */
  data_hora_inicio?: string;
};
export type PayloadEdicao = {
  comanda_id: string; empresa_id: string; desconto: number;
  atendimentos: PayloadAtendimento[]; itens: PayloadItem[]; pagamentos: PayloadPagamento[];
  troco_para_saldo?: true;
  /** 110: só confere e devolve o resumo (nada fica gravado). */
  simular?: true;
};
```

Em `EstadoEdicaoComanda` acrescentar:

```ts
  /** 110: agendamentoId → novo início (ISO), só dos atendimentos com dia/hora trocados. */
  datas?: Record<string, string>;
```

Em `montarPayloadEdicao`, trocar a linha de `atendimentos` por:

```ts
    atendimentos: montarAtendimentos(e.itens, e.pacoteLinks && Object.keys(e.pacoteLinks).length > 0 ? e.pacoteLinks : null)
      .map(a => (e.datas?.[a.agendamento_id] ? { ...a, data_hora_inicio: e.datas[a.agendamento_id] } : a)),
```

Substituir `editarComandaNoBanco`:

```ts
/**
 * Salva a edição de comanda fechada numa transação: `editar_comanda_v3` (110: troca de dia, ajustes no
 * mês atual e histórico), senão `editar_comanda_v2` (105), senão `editar_comanda` (090/093). Troca de dia
 * sem a 110 e vínculo de pacote sem a 105 são recusados. Sem nenhuma: `{ via: 'antigo' }`.
 */
export async function editarComandaNoBanco(db: ClienteDbRpc, payload: PayloadEdicao): Promise<ResultadoGravacaoComanda> {
  const v3 = await db.rpc('editar_comanda_v3', { p: payload });
  if (!v3.error) return { via: 'funcao' };
  if (v3.error.code !== 'PGRST202') throw erroDaFuncao(v3.error, 'editar a comanda', SEM_RESPOSTA_EDITAR);
  if (payload.atendimentos.some(a => a.data_hora_inicio)) {
    throw new ErroGravacaoComanda(MSG_DATA_SEM_110, 'PGRST202', false);
  }
  const v2 = await db.rpc('editar_comanda_v2', { p: payload });
  if (!v2.error) return { via: 'funcao' };
  if (v2.error.code !== 'PGRST202') throw erroDaFuncao(v2.error, 'editar a comanda', SEM_RESPOSTA_EDITAR);
  if (payload.atendimentos.some(a => 'pacote_cliente_id' in a)) {
    throw new ErroGravacaoComanda(MSG_VINCULO_EDICAO_SEM_105, 'PGRST202', false);
  }
  const { error } = await db.rpc('editar_comanda', { p: payload });
  if (error?.code === 'PGRST202') return { via: 'antigo' };
  if (error) throw erroDaFuncao(error, 'editar a comanda', SEM_RESPOSTA_EDITAR);
  return { via: 'funcao' };
}
```

Importar `MSG_DATA_SEM_110` de `./comanda-alteracoes` **não** (evita ciclo: `comanda-alteracoes` importa tipos de `comanda-gravacao`). Mover a constante `MSG_DATA_SEM_110` para `shared/comanda-gravacao.ts` e reexportá-la em `comanda-alteracoes.ts` com `export { MSG_DATA_SEM_110 } from './comanda-gravacao';` (e tirar a declaração de lá).

- [ ] **Step 5: Apagar `shared/comanda-reabrir.ts`**

```bash
git rm shared/comanda-reabrir.ts
```

Os imports dele em `web/app/(app)/comanda/page.tsx` e `mobile/app/(empresa)/nova-comanda.tsx` saem nas Tasks 4 e 5; até lá o `tsc` acusa — é esperado só entre as tasks.

- [ ] **Step 6: Rodar os testes**

Run (em `web/`): `npx vitest run tests/unit/comanda-alteracoes.test.ts tests/unit/comanda-gravacao*.test.ts`
Expected: PASS. Se testes antigos de `editarComandaNoBanco` esperavam `editar_comanda_v2` como 1ª chamada, atualizar a expectativa para v3 → v2 → v1.

- [ ] **Step 7: Commit**

```bash
git add shared/comanda-alteracoes.ts shared/comanda-gravacao.ts web/tests/unit/comanda-alteracoes.test.ts web/tests/unit/
git commit -m "feat(comanda): payload com troca de dia, simulação, resumo e histórico (shared)"
```

---

### Task 3: Números — receita de ajustes e rótulo da comissão de ajuste

**Files:**
- Modify: `shared/kpis-financeiros.ts`, `shared/kpis-financeiros-consultas.ts`, `shared/relatorios.ts`, `shared/equipe-consultas.ts`, `shared/comissoes.ts`, `shared/comissoes-consultas.ts`
- Modify: `web/tests/unit/fixtures/kpis-setembro-2026.ts` só se o tipo exigir (o campo novo é opcional)
- Test: `web/tests/unit/receita-ajustes.test.ts`

**Interfaces:**
- Produces:
  - `type ReceitaAjusteFinRow = { id: string; valor: Valor; data_ref: string; profissional_id: string | null }`
  - `DadosFinanceiros.receitaAjustes?: ReceitaAjusteFinRow[]`
  - `KpisFinanceiros.avulsasForaDoFechamento.ajustesComandas: number`
  - `carregarReceitaAjustes(db: ClienteDb, empresaId: string, l: Limites): Promise<ReceitaAjusteFinRow[]>` (banco sem a 110 → `[]`)
  - `receitaAjustesPorProfissional(rows: Pick<ReceitaAjusteFinRow, 'profissional_id' | 'valor'>[]): Record<string, number>`
  - `ComissaoDetalheRow.ajuste_descricao?: string | null`; `normalizarComissao` usa `ajuste_descricao` como `servicoNome`.

- [ ] **Step 1: Escrever o teste (falha)**

`web/tests/unit/receita-ajustes.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  calcularKpisFinanceiros, cartoesReceitasAvulsas, receitaAjustesPorProfissional, DADOS_VAZIOS,
} from '@shared/kpis-financeiros';
import { linhasResumoFinanceiro } from '@shared/relatorios';
import { normalizarComissao } from '@shared/comissoes';
import { limitesMes } from '@shared/periodos';

const dados = {
  ...DADOS_VAZIOS,
  receitaAjustes: [
    { id: '1', valor: '-20.00', data_ref: '2026-11-28T13:00:00Z', profissional_id: 'p' },
    { id: '2', valor: '20.00', data_ref: '2026-12-17T15:00:00Z', profissional_id: 'p' },
  ],
};

describe('receita de ajustes de comanda', () => {
  it('cada mês soma o ajuste pela data_ref', () => {
    expect(calcularKpisFinanceiros(dados, limitesMes('2026-11')).bruto).toBe(-20);
    expect(calcularKpisFinanceiros(dados, limitesMes('2026-12')).bruto).toBe(20);
    expect(calcularKpisFinanceiros(dados, limitesMes('2026-12')).avulsasForaDoFechamento.ajustesComandas).toBe(20);
  });

  it('aparece como cartão e linha do resumo quando diferente de zero', () => {
    const k = calcularKpisFinanceiros(dados, limitesMes('2026-12'));
    expect(cartoesReceitasAvulsas(k).map(c => c.id)).toContain('ajustesComandas');
    expect(linhasResumoFinanceiro(k, { isOwner: true, retiradasPeriodo: 0 }).map(l => l.id)).toContain('ajustesComandas');
  });

  it('por profissional (Equipe)', () => {
    expect(receitaAjustesPorProfissional(dados.receitaAjustes)).toEqual({ p: 0 });
  });

  it('comissão de ajuste mostra a descrição do ajuste', () => {
    const c = normalizarComissao({ id: 'c', profissional_id: 'p', agendamento_id: null, valor_servico: '20',
      percentual: '40', valor_comissao: '8', status: 'pendente', created_at: '2026-12-17T15:00:00Z',
      ajuste_descricao: 'Ajuste da comanda de 28/11/2026' });
    expect(c.servicoNome).toBe('Ajuste da comanda de 28/11/2026');
    expect(c.dataAtendimento).toBe('2026-12-17T15:00:00Z');
  });
});
```

Conferir em `shared/periodos.ts` o nome real da função de limites do mês (`limitesMes` é usada em `shared/equipe-consultas.ts`) e ajustar o import se estiver em outro módulo.

- [ ] **Step 2: Rodar e ver falhar**

Run (em `web/`): `npx vitest run tests/unit/receita-ajustes.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar em `shared/kpis-financeiros.ts`**

Depois de `SaldoMovFinRow`/`valorSaldoReceita`:

```ts
/** Ajuste de receita de comanda reaberta (migration 110): com sinal, conta pela data_ref. */
export type ReceitaAjusteFinRow = { id: string; valor: Valor; data_ref: string; profissional_id: string | null };
```

Em `DadosFinanceiros` acrescentar (opcional, como os fixtures antigos não têm):

```ts
  /** Pares de ajuste das comandas reabertas (110): −diferença no mês original, +diferença no mês da edição. */
  receitaAjustes?: ReceitaAjusteFinRow[];
```

Em `DADOS_VAZIOS` acrescentar `receitaAjustes: []`. Em `recortarDados`:

```ts
    receitaAjustes: (d.receitaAjustes ?? []).filter(x => contemInstante(l, x.data_ref)),
```

Em `ReceitasAvulsas` (o tipo de `avulsasForaDoFechamento`) acrescentar `ajustesComandas: number`; em `AVULSAS_ZERADAS` `ajustesComandas: 0`. Em `calcularKpisFinanceiros`:

```ts
  const ajustesMes: Record<string, number> = {};
  (d.receitaAjustes ?? []).forEach(x => somarEm(ajustesMes, chaveMesBRT(x.data_ref), num(x.valor)));
```

Incluir `ajustesMes` na lista `for (const m of [vendasMes, extrasMes, cancMes, reservaMes, saldoMes, ajustesMes])`, no laço dos meses `avulsas.ajustesComandas += ajustesMes[k] ?? 0;` e no retorno `ajustesComandas: arredondar(avulsas.ajustesComandas),`.

Em `CartaoReceitaAvulsa.id` acrescentar `'ajustesComandas'`; na lista de `cartoesReceitasAvulsas`:

```ts
    { id: 'ajustesComandas', rotulo: 'Ajustes de comandas', valor: a.ajustesComandas, sub: 'comandas reabertas' },
```

e o filtro passa a `c.id === 'saldoClientes' || c.id === 'ajustesComandas' ? c.valor !== 0 : c.valor > 0`.

Atualizar `notaAvulsasNoFechamento` para citar "ajustes de comandas" junto (texto: `Serviços extras, vendas, taxas, saldo de clientes e ajustes de comandas de ${meses} estão incluídos no fechamento importado.`) e procurar testes que comparam esse texto (`grep -rn "estão incluídos no fechamento importado" web/tests mobile`), atualizando-os.

Depois de `receitaExtrasPorProfissional`:

```ts
/** Ajustes de receita de comanda reaberta por profissional (Equipe). Sem profissional não é atribuído. */
export function receitaAjustesPorProfissional(rows: Pick<ReceitaAjusteFinRow, 'profissional_id' | 'valor'>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of rows) {
    if (!x.profissional_id) continue;
    out[x.profissional_id] = (out[x.profissional_id] ?? 0) + num(x.valor);
  }
  for (const k of Object.keys(out)) out[k] = arredondar(out[k]);
  return out;
}
```

- [ ] **Step 4: Carga em `shared/kpis-financeiros-consultas.ts`**

```ts
/** Ajustes de receita das comandas reabertas (110) com data_ref no período. Sem a 110 → []. */
export async function carregarReceitaAjustes(db: ClienteDb, empresaId: string, l: Limites): Promise<ReceitaAjusteFinRow[]> {
  try {
    return await buscarTodasOuLancar<ReceitaAjusteFinRow>((de, ate) => db.from('receita_ajustes')
      .select('id, valor, data_ref, profissional_id')
      .eq('empresa_id', empresaId)
      .gte('data_ref', l.startIso).lte('data_ref', l.endIso)
      .order('data_ref').order('id')
      .range(de, ate));
  } catch (e) {
    if (e instanceof Error && /receita_ajustes/.test(e.message)) return [];
    throw e;
  }
}
```

No `Promise.all` de carga dos dados financeiros (linha ~232), acrescentar `carregarReceitaAjustes(db, empresaId, l)` no fim e `receitaAjustes` no objeto devolvido. Importar `ReceitaAjusteFinRow`.

- [ ] **Step 5: Relatórios e Equipe**

Em `shared/relatorios.ts`, `LinhaResumoFinanceiro.id` ganha `'ajustesComandas'` e, logo depois da linha de `saldoClientes`:

```ts
  if (a.ajustesComandas !== 0) l.push({ id: 'ajustesComandas', rotulo: 'Ajustes de comandas', valor: a.ajustesComandas, tipo: 'entrada' });
```

Em `shared/equipe-consultas.ts`, no `Promise.all` acrescentar `carregarReceitaAjustes(db, empresaId, mes)`, desestruturar `ajustes`, e somar ao faturado:

```ts
  const extrasPorProf = receitaExtrasPorProfissional(extras);
  const ajustesPorProf = receitaAjustesPorProfissional(ajustes);
  for (const [k, v] of Object.entries(ajustesPorProf)) extrasPorProf[k] = Math.round(((extrasPorProf[k] ?? 0) + v) * 100) / 100;
  const stats = estatisticasDoMes(ags, extrasPorProf);
```

- [ ] **Step 6: Comissão de ajuste**

Em `shared/comissoes.ts`, `ComissaoDetalheRow` ganha `ajuste_descricao?: string | null;` e em `normalizarComissao`, antes do `return`:

```ts
  const ajuste = r.ajuste_descricao ?? null;
```

e no objeto: `dataAtendimento: ajuste ? r.created_at : (…expressão atual…)`, `valorAtendimento: ajuste ? null : (…atual…)`, `servicoNome: ajuste ?? (…atual…)`.

Em `shared/comissoes-consultas.ts`:

```ts
/** 110: descrição da comissão de ajuste de comanda reaberta. */
export const COLUNAS_COMISSAO_DETALHE_110 = `${COLUNAS_COMISSAO_DETALHE}, ajuste_descricao`;
```

e em `carregarComissoesDoPeriodo`, tentar primeiro `COLUNAS_COMISSAO_DETALHE_110`; se o erro citar `ajuste_descricao`, seguir o caminho atual:

```ts
  try {
    return await buscar(COLUNAS_COMISSAO_DETALHE_110);
  } catch (e) {
    if (!(e instanceof Error && /ajuste_descricao/.test(e.message))) {
      if (sem085(e)) return buscar(COLUNAS_COMISSAO_DETALHE_LEGADO);
      if (!erroSemDescontoRateado(e)) throw e;
    }
  }
```

(o bloco atual `try { return await buscar(COLUNAS_COMISSAO_DETALHE) } …` continua logo abaixo como 2ª tentativa).

- [ ] **Step 7: Rodar os testes**

Run (em `web/`): `npx vitest run tests/unit/receita-ajustes.test.ts tests/unit/kpis* tests/unit/relatorios* tests/unit/comissoes* tests/unit/equipe*`
Expected: PASS (atualizar textos de testes que conferem `notaAvulsasNoFechamento` ou listas exatas de cartões/linhas, se houver).

- [ ] **Step 8: Commit**

```bash
git add shared/ web/tests/unit/
git commit -m "feat(financeiro): ajustes de comandas reabertas no faturamento, na Equipe e nas comissões"
```

---

### Task 4: Web — tela da comanda

**Files:**
- Create: `web/components/comanda/ResumoAlteracaoDialog.tsx`, `web/components/comanda/HistoricoAlteracoes.tsx`
- Modify: `web/app/(app)/comanda/page.tsx`
- Test: `web/tests/unit/comanda-reabrir-telas.test.ts` (varredura de paridade, criado aqui e completado na Task 5)

**Interfaces:**
- Consumes: Task 2 (`simularEdicaoComanda`, `linhasResumoAlteracao`, `carregarAlteracoesComanda`, `linhasMudanca`, `instanteBRT`, constantes, `EstadoEdicaoComanda.datas`).

- [ ] **Step 1: Teste de varredura (falha)**

`web/tests/unit/comanda-reabrir-telas.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(process.cwd(), '..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

describe('reabrir comanda — telas', () => {
  const web = ler('web/app/(app)/comanda/page.tsx');
  it('web: simula, mostra o resumo, troca dia e hora e mostra o histórico', () => {
    expect(web).toMatch(/simularEdicaoComanda\(/);
    expect(web).toMatch(/<ResumoAlteracaoDialog/);
    expect(web).toMatch(/<HistoricoAlteracoes/);
    expect(web).toMatch(/ROTULO_DIA_HORA/);
    expect(web).toMatch(/datas: datasAlteradas/);
    expect(web).not.toMatch(/comanda-reabrir/);
    expect(web).toMatch(/Fechada em/);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run (em `web/`): `npx vitest run tests/unit/comanda-reabrir-telas.test.ts`
Expected: FAIL.

- [ ] **Step 3: Componentes**

`web/components/comanda/ResumoAlteracaoDialog.tsx`:

```tsx
'use client';

import { AlertTriangle } from 'lucide-react';
import { useScrollLock } from '@/lib/useScrollLock';
import { linhasResumoAlteracao, ROTULO_CONFIRMAR_ALTERACAO, TITULO_RESUMO_ALTERACAO, type ResumoAlteracao } from '@shared/comanda-alteracoes';

/** Resumo das mudanças da comanda reaberta (números do banco, via simulação) antes de gravar. */
export function ResumoAlteracaoDialog({ resumo, gravando, onConfirmar, onVoltar }: {
  resumo: ResumoAlteracao | null; gravando: boolean; onConfirmar: () => void; onVoltar: () => void;
}) {
  useScrollLock(!!resumo);
  if (!resumo) return null;
  const linhas = linhasResumoAlteracao(resumo, new Date().toISOString());
  return (
    <div className="bm-modal fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={gravando ? undefined : onVoltar} />
      <div className="relative rounded-2xl shadow-xl w-full max-w-md bg-surface border border-[var(--color-border)]">
        <div className="flex items-start gap-4 p-6 pb-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-amber-soft)' }}>
            <AlertTriangle size={18} style={{ color: 'var(--color-amber)' }} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-text">{TITULO_RESUMO_ALTERACAO}</h3>
            <ul className="mt-2 space-y-1.5">
              {linhas.map(l => <li key={l} className="text-sm text-text-2 break-words">{l}</li>)}
            </ul>
          </div>
        </div>
        <div className="flex gap-2 p-6 pt-3">
          <button type="button" onClick={onVoltar} disabled={gravando}
            className="flex-1 h-10 rounded-lg border border-[var(--color-border)] text-sm font-semibold text-text-2 disabled:opacity-50">
            Voltar
          </button>
          <button type="button" onClick={onConfirmar} disabled={gravando}
            className="flex-1 h-10 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
            {gravando ? 'Salvando...' : ROTULO_CONFIRMAR_ALTERACAO}
          </button>
        </div>
      </div>
    </div>
  );
}
```

`web/components/comanda/HistoricoAlteracoes.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { linhasMudanca, TITULO_HISTORICO, type AlteracaoComanda } from '@shared/comanda-alteracoes';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';

/** Bloco recolhido com o histórico de alterações da comanda fechada. */
export function HistoricoAlteracoes({ alteracoes }: { alteracoes: AlteracaoComanda[] }) {
  const [aberto, setAberto] = useState(false);
  if (alteracoes.length === 0) return null;
  return (
    <section className="mt-3 rounded-xl border border-[var(--color-border)] bg-surface">
      <button type="button" onClick={() => setAberto(a => !a)}
        className="w-full flex items-center justify-between px-4 py-2.5 text-[13px] font-semibold text-text">
        <span>{TITULO_HISTORICO} · {alteracoes.length}</span>
        <ChevronRight size={16} className={`transition-transform ${aberto ? 'rotate-90' : ''}`} />
      </button>
      {aberto && (
        <ul className="px-4 pb-3 space-y-3">
          {alteracoes.map(a => (
            <li key={a.id} className="text-[12.5px]">
              <p className="font-semibold text-text-2">{rotuloDataHoraBRT(a.feitaEm)} · {a.autor}</p>
              {a.mudancas.map(m => <p key={`${m.tipo}-${m.id}`} className="text-text-3 break-words">{linhasMudanca(m)}</p>)}
              {a.totalAntes !== a.totalDepois && (
                <p className="text-text-3">Total: {formatarMoeda(a.totalAntes)} → {formatarMoeda(a.totalDepois)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Integrar em `web/app/(app)/comanda/page.tsx`**

1. **Tirar a #178:** remover o import de `@shared/comanda-reabrir`, os estados `confirmaReabrir`/`reabrindo`, a função `confirmarReabrir`, o botão "Reabrir comanda" e o `<ConfirmDialog>` do fim (manter o import de `ConfirmDialog` só se ainda for usado no arquivo).
2. **Imports:**

```ts
import { simularEdicaoComanda, carregarAlteracoesComanda, instanteBRT, ROTULO_DIA_HORA, type ResumoAlteracao, type AlteracaoComanda } from '@shared/comanda-alteracoes';
import { ResumoAlteracaoDialog } from '@/components/comanda/ResumoAlteracaoDialog';
import { HistoricoAlteracoes } from '@/components/comanda/HistoricoAlteracoes';
import { chaveDiaBRT, horaBRT, rotuloDataHoraBRT } from '@shared/periodos';
```

(somar aos imports de `@shared/periodos` já existentes, sem duplicar nomes.)

3. **Estados** (junto de `comandaExistenteId`):

```ts
  // 110: dia e hora por atendimento na reabertura (originais do banco e os editados), resumo e histórico.
  const [datasOriginais, setDatasOriginais] = useState<Record<string, { dia: string; hora: string }>>({});
  const [datasEditadas,  setDatasEditadas]  = useState<Record<string, { dia: string; hora: string }>>({});
  const [resumoAlteracao, setResumoAlteracao] = useState<ResumoAlteracao | null>(null);
  const [alteracoes, setAlteracoes] = useState<AlteracaoComanda[]>([]);
  const [fechadaEm, setFechadaEm] = useState<{ at: string | null; original: string | null }>({ at: null, original: null });
  const datasAlteradas = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [id, d] of Object.entries(datasEditadas)) {
      const o = datasOriginais[id];
      if (o && (o.dia !== d.dia || o.hora !== d.hora)) out[id] = instanteBRT(d.dia, d.hora);
    }
    return out;
  }, [datasEditadas, datasOriginais]);
```

4. **Em `abrirComandaFechada`**, depois de `const agsDaComanda = …`:

```ts
    const orig: Record<string, { dia: string; hora: string }> = {};
    for (const ag of agsDaComanda) orig[ag.id] = { dia: chaveDiaBRT(ag.data_hora_inicio), hora: horaBRT(ag.data_hora_inicio) };
    setDatasOriginais(orig); setDatasEditadas(orig); setResumoAlteracao(null); setAlteracoes([]);
    setFechadaEm({ at: null, original: null });
    carregarAlteracoesComanda(supabase, comandaId)
      .then(l => { if (abertura === aberturaRef.current) setAlteracoes(l); })
      .catch(() => { /* histórico é só leitura: falha não bloqueia a edição */ });
    supabase.from('comandas').select('fechada_at, fechada_original_at').eq('id', comandaId).maybeSingle()
      .then(({ data }: { data: { fechada_at: string | null; fechada_original_at?: string | null } | null }) => {
        if (abertura === aberturaRef.current && data) setFechadaEm({ at: data.fechada_at, original: data.fechada_original_at ?? null });
      });
```

(se a coluna `fechada_original_at` não existir — banco sem a 110 — o select falha e `fechadaEm` fica vazio: o rótulo simplesmente não aparece.)

5. **Salvar com resumo.** Em `editarComanda(comandaId)`, passar `datas: datasAlteradas` no objeto de `montarPayloadEdicao({...})`. Antes de gravar, simular: renomear a função atual para `gravarEdicao(comandaId)` e criar:

```ts
  /** 110: confere no banco o que vai mudar (números exatos) e pede confirmação; sem mudanças grava direto. */
  async function editarComanda(comandaId: string) {
    setFechando(true);
    let resumo: ResumoAlteracao | null = null;
    try {
      resumo = await simularEdicaoComanda(supabase, montarPayloadDaEdicao(comandaId));
    } catch (e) {
      setFechando(false);
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível conferir as alterações.');
      return;
    }
    if (resumo && resumo.mudancas.length > 0) { setFechando(false); setResumoAlteracao(resumo); return; }
    await gravarEdicao(comandaId);
  }
```

onde `montarPayloadDaEdicao(comandaId)` é o `montarPayloadEdicao({...})` que hoje está dentro da função de gravação, extraído para ser usado pelos dois (mesmos campos + `datas: datasAlteradas`). Ao concluir a gravação com sucesso (`concluirEdicao`), limpar `setResumoAlteracao(null)`.

6. **Campo Dia e hora** — no painel da comanda, quando `comandaExistenteId` e `podeEditarFechada`, logo acima da lista de itens (antes do `itens.map` que renderiza os itens), um bloco por atendimento da comanda:

```tsx
{comandaExistenteId && Object.keys(datasEditadas).length > 0 && (
  <div className="mb-3 rounded-xl border border-[var(--color-border)] bg-surface p-3 space-y-2">
    <p className="text-[12px] font-semibold text-text-3">{ROTULO_DIA_HORA}</p>
    {Object.entries(datasEditadas).map(([agId, d]) => {
      const ag = clienteSel?.agendamentos.find(a => a.id === agId);
      return (
        <div key={agId} className="flex items-center gap-2">
          <span className="flex-1 min-w-0 truncate text-[13px] text-text">{ag?.servico?.nome ?? 'Atendimento'}</span>
          <input type="date" value={d.dia} disabled={!podeEditarFechada || fechando}
            onChange={e => setDatasEditadas(p => ({ ...p, [agId]: { ...p[agId], dia: e.target.value } }))}
            className="h-9 rounded-lg border border-[var(--color-border)] bg-bg px-2 text-[13px]" />
          <input type="time" value={d.hora} disabled={!podeEditarFechada || fechando}
            onChange={e => setDatasEditadas(p => ({ ...p, [agId]: { ...p[agId], hora: e.target.value } }))}
            className="h-9 rounded-lg border border-[var(--color-border)] bg-bg px-2 text-[13px]" />
        </div>
      );
    })}
  </div>
)}
```

7. **"Fechada em"** — no cabeçalho da comanda (abaixo de `resumoCabecalhoComanda(...)`):

```tsx
{comandaExistenteId && fechadaEm.at && (
  <p className="text-xs text-text-3">
    Fechada em {rotuloDataHoraBRT(fechadaEm.at)}
    {fechadaEm.original && fechadaEm.original !== fechadaEm.at ? ` · fechada originalmente em ${rotuloDataHoraBRT(fechadaEm.original)}` : ''}
  </p>
)}
```

8. **Histórico e diálogo** — `<HistoricoAlteracoes alteracoes={alteracoes} />` logo abaixo do bloco de dia e hora; e antes do `</div>` final do componente:

```tsx
      <ResumoAlteracaoDialog
        resumo={resumoAlteracao}
        gravando={fechando}
        onVoltar={() => setResumoAlteracao(null)}
        onConfirmar={() => { if (comandaExistenteId) gravarEdicao(comandaExistenteId); }}
      />
```

- [ ] **Step 5: Verificar**

Run (em `web/`): `npx vitest run tests/unit/comanda-reabrir-telas.test.ts tests/unit/comanda*.test.ts` e `npx tsc --noEmit`
Expected: PASS e zero erros de tipo no web.

- [ ] **Step 6: Commit**

```bash
git add web/components/comanda web/app/\(app\)/comanda/page.tsx web/tests/unit/comanda-reabrir-telas.test.ts
git commit -m "feat(comanda): reabrir no web com dia e hora, resumo antes de salvar e histórico"
```

---

### Task 5: App — tela da comanda

**Files:**
- Create: `mobile/components/comanda/ResumoAlteracaoModal.tsx`, `mobile/components/comanda/HistoricoAlteracoes.tsx`
- Modify: `mobile/app/(empresa)/nova-comanda.tsx`
- Test: `web/tests/unit/comanda-reabrir-telas.test.ts` (acrescentar o bloco do app)

**Interfaces:**
- Consumes: Task 2 (mesmas funções e constantes da Task 4).

- [ ] **Step 1: Teste de varredura (falha)**

Acrescentar em `web/tests/unit/comanda-reabrir-telas.test.ts`, dentro do `describe`:

```ts
  const app = ler('mobile/app/(empresa)/nova-comanda.tsx');
  it('app: mesmas peças do web', () => {
    expect(app).toMatch(/simularEdicaoComanda\(/);
    expect(app).toMatch(/<ResumoAlteracaoModal/);
    expect(app).toMatch(/<HistoricoAlteracoes/);
    expect(app).toMatch(/ROTULO_DIA_HORA/);
    expect(app).toMatch(/datas: datasAlteradas/);
    expect(app).not.toMatch(/comanda-reabrir/);
    expect(app).toMatch(/Fechada em/);
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run (em `web/`): `npx vitest run tests/unit/comanda-reabrir-telas.test.ts`
Expected: FAIL no bloco do app.

- [ ] **Step 3: Componentes do app**

As cores vêm de `const { C } = useTema();` (`@/lib/tema`), igual à `nova-comanda.tsx`.

`mobile/components/comanda/ResumoAlteracaoModal.tsx`:

```tsx
import { ActivityIndicator, Modal, Text, TouchableOpacity, View } from 'react-native';
import { linhasResumoAlteracao, ROTULO_CONFIRMAR_ALTERACAO, TITULO_RESUMO_ALTERACAO, type ResumoAlteracao } from '@shared/comanda-alteracoes';
import { useTema } from '@/lib/tema';

/** Resumo das mudanças da comanda reaberta antes de gravar (números do banco, via simulação). */
export function ResumoAlteracaoModal({ resumo, gravando, onConfirmar, onVoltar }: {
  resumo: ResumoAlteracao | null; gravando: boolean; onConfirmar: () => void; onVoltar: () => void;
}) {
  const { C } = useTema();
  const linhas = resumo ? linhasResumoAlteracao(resumo, new Date().toISOString()) : [];
  return (
    <Modal visible={!!resumo} transparent animationType="fade" onRequestClose={gravando ? undefined : onVoltar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 }}>
        <View style={{ backgroundColor: C.surface, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: C.border }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: C.text }}>{TITULO_RESUMO_ALTERACAO}</Text>
          <View style={{ marginTop: 10, gap: 6 }}>
            {linhas.map(l => (
              <Text key={l} style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>{l}</Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
            <TouchableOpacity onPress={onVoltar} disabled={gravando} activeOpacity={0.7}
              style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', opacity: gravando ? 0.5 : 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text2 }}>Voltar</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onConfirmar} disabled={gravando} activeOpacity={0.8}
              style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: gravando ? 0.5 : 1 }}>
              {gravando ? <ActivityIndicator color="#fff" /> : (
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>{ROTULO_CONFIRMAR_ALTERACAO}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
```

`mobile/components/comanda/HistoricoAlteracoes.tsx`:

```tsx
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { linhasMudanca, TITULO_HISTORICO, type AlteracaoComanda } from '@shared/comanda-alteracoes';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { useTema } from '@/lib/tema';

/** Bloco recolhido com o histórico de alterações da comanda fechada. */
export function HistoricoAlteracoes({ alteracoes }: { alteracoes: AlteracaoComanda[] }) {
  const { C } = useTema();
  const [aberto, setAberto] = useState(false);
  if (alteracoes.length === 0) return null;
  return (
    <View style={{ marginTop: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <TouchableOpacity onPress={() => setAberto(a => !a)} activeOpacity={0.7}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{TITULO_HISTORICO} · {alteracoes.length}</Text>
        <ChevronRight size={16} color={C.text3} style={{ transform: [{ rotate: aberto ? '90deg' : '0deg' }] }} />
      </TouchableOpacity>
      {aberto && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 12 }}>
          {alteracoes.map(a => (
            <View key={a.id} style={{ gap: 2 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.text2 }}>
                {rotuloDataHoraBRT(a.feitaEm)} · {a.autor}
              </Text>
              {a.mudancas.map(m => (
                <Text key={`${m.tipo}-${m.id}`} style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>{linhasMudanca(m)}</Text>
              ))}
              {a.totalAntes !== a.totalDepois && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                  Total: {formatarMoeda(a.totalAntes)} → {formatarMoeda(a.totalDepois)}
                </Text>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
```

- [ ] **Step 4: Integrar em `mobile/app/(empresa)/nova-comanda.tsx`**

Mesmos passos 1–8 da Task 4, com estas trocas:
1. Tirar a #178: import de `@shared/comanda-reabrir`, estado `reabrindo`, `pedirReabrir` e o botão no fim do `ScrollView`.
2. Estados `datasOriginais`, `datasEditadas`, `resumoAlteracao`, `alteracoes`, `fechadaEm` e o `useMemo` `datasAlteradas` — código idêntico ao da Task 4, passo 3.
3. Carga ao abrir a comanda fechada: na função que abre a comanda fechada (a que chama `setComandaExistenteId(comandaId)`), o mesmo trecho da Task 4, passo 4 (o app tem `supabase` de `@/lib/supabase`; usar o contador de abertura que a função já usa, se houver, senão conferir `comandaId === comandaExistenteIdRef.current`).
4. Salvar: a função `editarComanda(comandaExistenteId)` chamada por `fecharComanda` vira simulação + `gravarEdicao`, como na Task 4 passo 5; erro da simulação → `Alert.alert('Não é possível salvar', mensagem)`.
5. Dia e hora: o app não tem `<input type="date">`. Usar dois `TextInput` com máscara: dia `DD/MM/AAAA` e hora `HH:mm` (procurar a máscara de data já usada no app: `grep -rn "mascaraData\|maskData\|DD/MM/AAAA" mobile shared | head`), convertendo para `yyyy-MM-dd` antes de guardar em `datasEditadas`. Bloco no início do `ScrollView` quando `emEdicao`, com o rótulo `ROTULO_DIA_HORA`, uma linha por atendimento (nome do serviço à esquerda, os dois campos à direita), `keyboardType="number-pad"`.
6. "Fechada em": `<Text>` com `Fechada em {rotuloDataHoraBRT(fechadaEm.at)}` (+ "fechada originalmente em …") abaixo do nome da cliente no topo da comanda em edição.
7. `<HistoricoAlteracoes alteracoes={alteracoes} />` abaixo do bloco de dia e hora; `<ResumoAlteracaoModal resumo={resumoAlteracao} gravando={fechando} onVoltar={() => setResumoAlteracao(null)} onConfirmar={() => { if (comandaExistenteId) gravarEdicao(comandaExistenteId); }} />` antes do `</KeyboardAvoidingView>`.

- [ ] **Step 5: Verificar**

Run (em `web/`): `npx vitest run tests/unit/comanda-reabrir-telas.test.ts`
Run (em `mobile/`): `npx tsc --noEmit`
Expected: PASS; no app, só o erro já existente em `hooks/useAgenda.ts`.

- [ ] **Step 6: Commit**

```bash
git add mobile/components/comanda "mobile/app/(empresa)/nova-comanda.tsx" web/tests/unit/comanda-reabrir-telas.test.ts
git commit -m "feat(comanda): reabrir no app com dia e hora, resumo antes de salvar e histórico"
```

---

### Task 6: Agenda — "Agendado em" e "Comanda fechada em"

**Files:**
- Modify: detalhe do atendimento no web (`web/app/(app)/agenda/page.tsx`, modal de detalhe) e no app (componente de detalhe do atendimento em `mobile/components/atendimento/` ou `mobile/app/(empresa)/`)
- Modify: `shared/agenda.ts` (rótulos)
- Test: `web/tests/unit/agenda-datas-registro.test.ts`

**Interfaces:**
- Produces: `rotuloAgendadoEm(createdAt: string | null): string | null` e `rotuloComandaFechadaEm(fechadaAt: string | null): string | null` em `shared/agenda.ts`.

- [ ] **Step 1: Teste (falha)**

`web/tests/unit/agenda-datas-registro.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rotuloAgendadoEm, rotuloComandaFechadaEm } from '@shared/agenda';

describe('agenda — datas de registro', () => {
  it('rótulos', () => {
    expect(rotuloAgendadoEm('2026-11-20T17:05:00Z')).toBe('Agendado em 20/11 às 14:05');
    expect(rotuloAgendadoEm(null)).toBeNull();
    expect(rotuloComandaFechadaEm('2026-11-28T21:42:00Z')).toBe('Comanda fechada em 28/11 às 18:42');
  });
  it('web e app mostram os dois', () => {
    const raiz = join(process.cwd(), '..');
    const web = readFileSync(join(raiz, 'web/app/(app)/agenda/page.tsx'), 'utf8');
    expect(web).toMatch(/rotuloAgendadoEm\(/);
    expect(web).toMatch(/rotuloComandaFechadaEm\(/);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run (em `web/`): `npx vitest run tests/unit/agenda-datas-registro.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

Em `shared/agenda.ts`:

```ts
// somar rotuloDataHoraBRT ao import já existente de './periodos'

/** 'Agendado em 20/11 às 14:05' (agendamentos.created_at, Brasília); null sem a data. */
export function rotuloAgendadoEm(createdAt: string | null | undefined): string | null {
  return createdAt ? `Agendado em ${rotuloDataHoraBRT(createdAt)}` : null;
}
/** 'Comanda fechada em 28/11 às 18:42' (comandas.fechada_at); null sem comanda. */
export function rotuloComandaFechadaEm(fechadaAt: string | null | undefined): string | null {
  return fechadaAt ? `Comanda fechada em ${rotuloDataHoraBRT(fechadaAt)}` : null;
}
```

(se `shared/agenda.ts` já importa de `./periodos`, só somar o nome.)

Web: localizar a consulta que carrega o atendimento do detalhe (`grep -n "select(" "web/app/(app)/agenda/page.tsx" | head`) e incluir `created_at, comanda:comandas(fechada_at)` nas colunas do atendimento (se a lista já traz `created_at`, só a relação). No detalhe do atendimento, abaixo do status:

```tsx
{rotuloAgendadoEm(ag.created_at) && <p className="text-xs text-text-3">{rotuloAgendadoEm(ag.created_at)}</p>}
{rotuloComandaFechadaEm(ag.comanda?.fechada_at) && <p className="text-xs text-text-3">{rotuloComandaFechadaEm(ag.comanda?.fechada_at)}</p>}
```

e acrescentar `created_at?: string | null; comanda?: { fechada_at: string | null } | null` no tipo do atendimento do arquivo.

App: o mesmo nas duas telas de detalhe, `mobile/app/(empresa)/agendamento/[id].tsx` e `mobile/app/(profissional)/agendamento/[id].tsx`: colunas `created_at, comanda:comandas(fechada_at)` na consulta do detalhe e dois `<Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>` com os rótulos. Acrescentar ao teste:

```ts
    for (const p of ['mobile/app/(empresa)/agendamento/[id].tsx', 'mobile/app/(profissional)/agendamento/[id].tsx']) {
      expect(readFileSync(join(raiz, p), 'utf8')).toMatch(/rotuloAgendadoEm\(/);
    }
```

**Atenção:** outra sessão está mexendo na tela da Agenda do app (bug do esqueleto/cabeçalho). Antes desta task, conferir `git log --oneline -5 -- mobile/` e `git status`; se aquele trabalho ainda não entrou, mexer só no componente de **detalhe** do atendimento, nunca no cabeçalho/esqueleto da Agenda.

- [ ] **Step 4: Verificar**

Run (em `web/`): `npx vitest run tests/unit/agenda-datas-registro.test.ts tests/unit/agenda*.test.ts tests/unit/paridade-agenda*.test.ts` e `npx tsc --noEmit`; (em `mobile/`) `npx tsc --noEmit`.
Expected: PASS; tipos sem erro novo.

- [ ] **Step 5: Commit**

```bash
git add shared/agenda.ts web/app/\(app\)/agenda/page.tsx mobile/ web/tests/unit/agenda-datas-registro.test.ts
git commit -m "feat(agenda): mostra quando o atendimento foi agendado e quando a comanda fechou"
```

---

### Task 7: Fechamento — documentação, suíte completa e PR

**Files:**
- Modify: `CLAUDE.md`
- Modify: descrição da PR #178

- [ ] **Step 1: CLAUDE.md**

Em "Decisões do dono", trocar a linha de 2026-12-16 ("Comanda fechada por engano pode ser reaberta…") por:

```
- Comanda fechada pode ser reaberta: troca de dia leva agenda, comanda e comissão pendente para a nova data; mudança de valor fica no mês atual como ajuste (receita e comissão, positivo ou negativo), e o mês original não muda; cada reabertura fica no histórico (2026-12-17).
```

Em "Problemas conhecidos", substituir a seção "2026-12-16 — Reabrir comanda (110)" por:

```
### 2026-12-17 — Reabrir comanda com ajustes no mês atual (110)
- A 110 precisa ser aplicada depois da 109; sem ela a tela salva como antes (v2) e recusa troca de dia.
- Comissão original continua acertada pelos triggers 075/085 (inclusive quando paga); o par de ajuste devolve o mês dela. Nas listas de comissão do mês original aparecem a linha original (valor novo) e a de ajuste.
- Pagamento novo ou alterado na edição continua com `created_at = fechada_at` (como na v2).
- Rankings (top serviços/profissionais/clientes) não somam os ajustes; só faturamento, Financeiro, Relatórios e Equipe.
- Comissão já paga não muda de data na troca de dia.
- Sem verificação visual das telas novas.
```

- [ ] **Step 2: Suíte completa e tipos**

Run (em `web/`): `npx vitest run` e `npx tsc --noEmit`; (em `mobile/`) `npx tsc --noEmit`.
Expected: só as falhas já conhecidas (api-equipe ×3, pacotes-valor-permissao, permissoes-matriz; `hooks/useAgenda.ts` no app). Qualquer outra falha é desta entrega e precisa ser corrigida.

- [ ] **Step 3: Commit, push e PR**

```bash
git add CLAUDE.md
git commit -m "docs: decisão e pendências da reabertura com ajustes (110)"
git push
gh pr edit 178 --title "Reabrir comanda: troca de dia, ajustes no mês atual e histórico (110)" --body-file <arquivo com a descrição nova>
```

A descrição nova resume a spec (o que muda, regras de dinheiro, telas, migration 110 depois da 109, testes, pendências) e termina com `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
