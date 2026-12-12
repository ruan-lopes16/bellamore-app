# Saldo de cliente — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cliente pode pagar adiantado um valor livre que vira saldo; a comanda usa esse saldo
como forma de pagamento; o faturamento conta o dinheiro no mês em que foi pago.

**Architecture:** Uma tabela-extrato `saldo_movimentos` (crédito / uso / ajuste). O uso do saldo
é uma linha normal de `pagamentos` com o método novo `saldo`: um trigger em `pagamentos` cria os
movimentos de uso (FIFO pelo crédito que vence primeiro) e recusa se faltar saldo. Assim
`fechar_comanda`/`editar_comanda_v2` só precisam aceitar o método novo (patch da lista de métodos,
sem reescrever as funções). O faturamento soma créditos por `pago_em` e subtrai usos e ajustes
pela data do movimento.

**Tech Stack:** Supabase (Postgres, RLS, plpgsql), Next.js 16 (web/PWA), Expo/React Native
(`mobile/`), código compartilhado em `shared/`, testes Vitest + PGlite em `web/tests/unit`.

**Spec:** `docs/specs/2026-12-11-saldo-cliente.md`

## Global Constraints

- Toda mudança de tela vale no web desktop, PWA e app nativo (`mobile/`).
- Textos da interface em português, sem reticências: quebrar linha em vez de cortar com "…".
- Recebimento do saldo entra no faturamento no mês de `pago_em` (decisão do dono, 2026-12-11).
- O valor da comanda pago com saldo **não** conta de novo: é subtraído na data do uso.
- Comissão não muda (continua sobre o serviço, na conclusão).
- Expiração opcional: `empresas.saldo_expira_ativo` (padrão `false`) + `saldo_validade_dias`;
  cada lançamento pode mudar a validade (dias ou "não expira").
- Saldo é livre: qualquer comanda da cliente pode usar. `agendamento_origem_id` é só histórico.
- Cancelar/faltar não mexe no saldo. Adiantados antigos em `taxas_reserva` continuam como estão.
- Migrations novas: `107_pagamento_metodo_saldo.sql` e `108_saldo_cliente.sql`, idempotentes, com RLS.
- Comandos de teste rodam dentro de `web/`: `npx vitest run <arquivo>`; tipos: `npx tsc --noEmit`
  em `web/` e em `mobile/`.
- Rodapé dos commits: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/107_pagamento_metodo_saldo.sql` (novo) | valor `saldo` no enum `pagamento_metodo` (migration própria: valor de enum novo não pode ser usado na mesma transação) |
| `supabase/migrations/108_saldo_cliente.sql` (novo) | colunas da empresa, tabela, RLS, funções de leitura, trigger de uso, patch dos métodos aceitos nas RPCs da comanda |
| `shared/saldo-cliente.ts` (novo) | regras puras: validade, payload de crédito/ajuste, quanto usar na comanda, extrato |
| `shared/saldo-cliente-consultas.ts` (novo) | leituras/gravações no Supabase (saldo disponível, extrato, lançar, ajustar) |
| `shared/dominio.ts`, `shared/comanda-recibo.ts` | rótulo do método `saldo` |
| `shared/taxa-reserva.ts` | validação do adiantado sem teto (pode passar do total) |
| `shared/kpis-financeiros.ts`, `shared/kpis-financeiros-consultas.ts` | receita e taxa de cartão do saldo; card "Saldo de clientes" |
| `web/components/PagamentoAdiantadoCampo.tsx` | texto do campo (agora vira saldo) |
| `web/components/SaldoCliente.tsx` (novo) | cartão de saldo + extrato + modal "Adicionar saldo"/"Devolver" (web) |
| `mobile/components/SaldoCliente.tsx` (novo) | o mesmo no app |
| `web/app/(app)/agenda/page.tsx`, `mobile/app/(empresa)/novo-agendamento.tsx` | adiantado grava crédito; aviso de saldo disponível |
| `web/app/(app)/comanda/page.tsx`, `mobile/app/(empresa)/nova-comanda.tsx` | split "Saldo da cliente" automático |
| `web/app/(app)/clientes/[id]/page.tsx`, `mobile/app/(empresa)/cliente/[id].tsx` | cartão de saldo na ficha |
| `web/app/(app)/configuracoes/page.tsx`, `mobile/app/(empresa)/configuracoes.tsx` | expiração |
| `web/app/(app)/financeiro/page.tsx` + tela de financeiro do app | KPI "Saldo de clientes em aberto" |

---

### Task 1: Banco — enum, tabela, RLS, trigger de uso e RPCs da comanda

**Files:**
- Create: `supabase/migrations/107_pagamento_metodo_saldo.sql`
- Create: `supabase/migrations/108_saldo_cliente.sql`
- Test: `web/tests/unit/saldo-cliente-108-pglite.test.ts`

**Interfaces:**
- Produces (SQL):
  - tabela `public.saldo_movimentos` (colunas abaixo)
  - `public.saldo_disponivel_cliente(p_cliente uuid) returns numeric`
  - `public.saldo_clientes_em_aberto(p_empresa uuid) returns numeric`
  - `public.saldo_creditos_cliente(p_cliente uuid) returns table (credito_id uuid, valor numeric, restante numeric, pago_em timestamptz, expira_em timestamptz, vencido boolean)`
  - `pagamentos.metodo = 'saldo'` aceito por `fechar_comanda`, `editar_comanda`, `editar_comanda_v2`
  - colunas `empresas.saldo_expira_ativo boolean`, `empresas.saldo_validade_dias integer`

- [ ] **Step 1: Escrever a migration 107**

```sql
-- 107_pagamento_metodo_saldo.sql
-- Método "saldo" (saldo da cliente usado na comanda). Arquivo separado: um valor novo de enum
-- não pode ser usado na mesma transação em que foi criado.
do $$
begin
  if exists (select 1 from pg_type where typname = 'pagamento_metodo') then
    alter type public.pagamento_metodo add value if not exists 'saldo';
  end if;
end $$;
```

- [ ] **Step 2: Escrever o teste PGlite (falha: tabela não existe)**

Montar o esquema copiando **literalmente** o `beforeAll` de
`web/tests/unit/pendencias-100-pglite.test.ts` (fixtures + migrations 090 → 099, depois a 100),
e em seguida aplicar `101_conferencias_banco.sql` … `106_estoque_movimentos_leitura.sql`,
`107_pagamento_metodo_saldo.sql` e `108_saldo_cliente.sql` duas vezes (idempotência). Se alguma
das 101–106 depender de objeto ausente nas fixtures, aplicar só as que as RPCs da comanda exigem
(a 105 redefine `editar_comanda_v2`; ela é obrigatória). Usar os helpers `como`, `admin`, `erro`
do mesmo arquivo.

```ts
// @vitest-environment node
// (cabeçalho, ids, helpers e beforeAll copiados de pendencias-100-pglite.test.ts, mais:)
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

  it('fechar_comanda aceita o método saldo', async () => {
    await admin('reset role');
    const def = (await admin<{ d: string }>(`select pg_get_functiondef('public.fechar_comanda(jsonb)'::regprocedure) as d`))[0].d;
    expect(def).toContain(`'cortesia', 'saldo')`);
  });

  it('saldo_clientes_em_aberto soma o disponível da empresa', async () => {
    await como(DONA);
    const r = await db.query<{ s: string }>('select public.saldo_clientes_em_aberto($1) as s', [E]);
    expect(Number(r.rows[0].s)).toBe(290); // 270 + 20 do crédito da profissional
  });
});
```

- [ ] **Step 3: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-108-pglite.test.ts`
Expected: FAIL (arquivo `108_saldo_cliente.sql` inexistente / `relation "saldo_movimentos" does not exist`).

- [ ] **Step 4: Escrever a migration 108**

```sql
-- 108_saldo_cliente.sql
-- Saldo da cliente (spec docs/specs/2026-12-11-saldo-cliente.md). Pagamento adiantado vira crédito
-- livre; a comanda usa o saldo como forma de pagamento ('saldo', migration 107); um trigger em
-- pagamentos grava o uso (FIFO pelo crédito que vence antes) e recusa se faltar saldo.

-- (1) Configuração da empresa
alter table public.empresas
  add column if not exists saldo_expira_ativo boolean not null default false,
  add column if not exists saldo_validade_dias integer;
do $$ begin
  alter table public.empresas add constraint empresas_saldo_validade_check
    check (saldo_validade_dias is null or saldo_validade_dias > 0);
exception when duplicate_object then null; end $$;

-- (2) Extrato
create table if not exists public.saldo_movimentos (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id),
  cliente_id            uuid not null references public.clientes(id),
  tipo                  text not null,
  valor                 numeric(10,2) not null,
  credito_id            uuid references public.saldo_movimentos(id),
  pagamento_id          uuid references public.pagamentos(id) on delete cascade,
  metodo                text,
  parcelas              integer not null default 1,
  bandeira              text,
  maquininha_id         uuid,
  taxa_perc             numeric,
  valor_liquido         numeric(10,2),
  pago_em               timestamptz,
  expira_em             timestamptz,
  agendamento_origem_id uuid references public.agendamentos(id) on delete set null,
  observacao            text,
  created_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  constraint saldo_mov_tipo_check  check (tipo in ('credito', 'uso', 'ajuste')),
  constraint saldo_mov_valor_check check (valor > 0),
  constraint saldo_mov_metodo_check check (metodo is null or metodo in ('dinheiro', 'pix', 'credito', 'debito')),
  constraint saldo_mov_campos_check check (
       (tipo = 'credito' and credito_id is null and pagamento_id is null and pago_em is not null)
    or (tipo = 'uso'     and credito_id is not null and pagamento_id is not null)
    or (tipo = 'ajuste'  and credito_id is not null and pagamento_id is null))
);
create index if not exists saldo_mov_cliente_idx  on public.saldo_movimentos (cliente_id, tipo);
create index if not exists saldo_mov_credito_idx  on public.saldo_movimentos (credito_id);
create index if not exists saldo_mov_empresa_data on public.saldo_movimentos (empresa_id, pago_em, created_at);

alter table public.saldo_movimentos enable row level security;
grant select, insert on public.saldo_movimentos to authenticated;

drop policy if exists "saldo_movimentos: membro ve" on public.saldo_movimentos;
create policy "saldo_movimentos: membro ve" on public.saldo_movimentos
  for select using (empresa_id = any(minha_empresas()));

drop policy if exists "saldo_movimentos: membro lanca credito" on public.saldo_movimentos;
create policy "saldo_movimentos: membro lanca credito" on public.saldo_movimentos
  for insert with check (
    tipo = 'credito'
    and empresa_id = any(minha_empresas())
    and created_by = auth.uid()
    and exists (select 1 from public.clientes c where c.id = cliente_id and c.empresa_id = saldo_movimentos.empresa_id));

drop policy if exists "saldo_movimentos: gestora ajusta" on public.saldo_movimentos;
create policy "saldo_movimentos: gestora ajusta" on public.saldo_movimentos
  for insert with check (
    tipo = 'ajuste'
    and is_gestor_ou_owner(empresa_id)
    and exists (select 1 from public.saldo_movimentos c
                 where c.id = credito_id and c.tipo = 'credito'
                   and c.empresa_id = saldo_movimentos.empresa_id and c.cliente_id = saldo_movimentos.cliente_id));
-- Sem update/delete: correção é por 'ajuste'; uso só pelo trigger (security definer).

-- (3) Leitura: créditos com o restante de cada um
create or replace function public.saldo_creditos_cliente(p_cliente uuid)
returns table (credito_id uuid, valor numeric, restante numeric, pago_em timestamptz, expira_em timestamptz, vencido boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.valor,
         c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0),
         c.pago_em, c.expira_em,
         (c.expira_em is not null and c.expira_em <= now())
    from saldo_movimentos c
   where c.tipo = 'credito' and c.cliente_id = p_cliente
     and c.empresa_id = any(minha_empresas())
   order by c.expira_em nulls last, c.pago_em, c.id;
$$;

create or replace function public.saldo_disponivel_cliente(p_cliente uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(restante), 0) from public.saldo_creditos_cliente(p_cliente)
   where not vencido and restante > 0;
$$;

create or replace function public.saldo_clientes_em_aberto(p_empresa uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0)), 0)
    from saldo_movimentos c
   where c.tipo = 'credito' and c.empresa_id = p_empresa
     and p_empresa = any(minha_empresas())
     and (c.expira_em is null or c.expira_em > now());
$$;
grant execute on function public.saldo_creditos_cliente(uuid), public.saldo_disponivel_cliente(uuid),
  public.saldo_clientes_em_aberto(uuid) to authenticated;

-- (4) Uso: trigger em pagamentos
create or replace function public.fn_saldo_uso_pagamento()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cliente uuid;
  v_falta   numeric;
  v_quando  timestamptz;
  v_parte   numeric;
  r         record;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.metodo::text = 'saldo' then
    delete from saldo_movimentos where pagamento_id = old.id;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.metodo::text <> 'saldo' or new.valor <= 0 then return new; end if;

  if new.comanda_id is null or new.venda_id is not null then
    raise exception 'O saldo da cliente só pode ser usado na comanda.';
  end if;
  select clientes_id into v_cliente from comandas where id = new.comanda_id;
  if v_cliente is null then
    raise exception 'Para usar saldo, escolha uma cliente cadastrada.';
  end if;

  -- Trava os créditos da cliente: duas comandas ao mesmo tempo não gastam o mesmo saldo.
  perform 1 from saldo_movimentos
   where cliente_id = v_cliente and empresa_id = new.empresa_id and tipo = 'credito'
   order by id for update;

  -- Validade vista na data do pagamento: reeditar uma comanda antiga não falha por crédito vencido depois.
  v_quando := coalesce(new.created_at, now());
  v_falta := new.valor;
  for r in
    select c.id,
           c.valor - coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0) as restante
      from saldo_movimentos c
     where c.tipo = 'credito' and c.cliente_id = v_cliente and c.empresa_id = new.empresa_id
       and (c.expira_em is null or c.expira_em > v_quando)
     order by c.expira_em nulls last, c.pago_em, c.id
  loop
    exit when v_falta <= 0.005;
    continue when r.restante <= 0;
    v_parte := least(r.restante, v_falta);
    insert into saldo_movimentos (empresa_id, cliente_id, tipo, valor, credito_id, pagamento_id, created_at, created_by)
    values (new.empresa_id, v_cliente, 'uso', v_parte, r.id, new.id, v_quando, auth.uid());
    v_falta := v_falta - v_parte;
  end loop;

  if v_falta > 0.005 then
    raise exception 'Saldo da cliente insuficiente: faltam R$ %.', replace(to_char(v_falta, 'FM999999990.00'), '.', ',');
  end if;
  return new;
end $$;

drop trigger if exists trg_saldo_uso_pagamento on public.pagamentos;
create trigger trg_saldo_uso_pagamento
  after insert or update of metodo, valor, comanda_id or delete on public.pagamentos
  for each row execute function public.fn_saldo_uso_pagamento();

-- (5) RPCs da comanda aceitam o método 'saldo' (patch só da lista de métodos, sem reescrever).
do $$
declare
  f      text;
  v_def  text;
  v_novo text;
begin
  foreach f in array array['public.fechar_comanda(jsonb)', 'public.editar_comanda(jsonb)', 'public.editar_comanda_v2(jsonb)'] loop
    if to_regprocedure(f) is null then continue; end if;
    v_def := pg_get_functiondef(to_regprocedure(f));
    if position('''cortesia'', ''saldo'')' in v_def) > 0 then continue; end if;
    v_novo := replace(v_def, '''debito'', ''cortesia'')', '''debito'', ''cortesia'', ''saldo'')');
    if v_novo = v_def then
      raise exception '108: lista de métodos não encontrada em %', f;
    end if;
    execute v_novo;
  end loop;
end $$;
```

Antes de rodar, conferir com `grep -n "'debito', 'cortesia')" supabase/migrations/09*.sql supabase/migrations/10*.sql`
que a lista tem exatamente esse texto nas três funções (na 090/093/096/105). Se a 105 escrever
diferente, ajustar o `replace` para o texto real (o `raise` protege contra patch silencioso).

- [ ] **Step 5: Rodar e confirmar que passa**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-108-pglite.test.ts`
Expected: PASS (11 testes).

- [ ] **Step 6: Teste de ponta a ponta pela RPC**

Acrescentar ao mesmo arquivo um teste que chama `public.fechar_comanda` com um atendimento
concluído de R$ 150 da cliente `CL` e `pagamentos: [{ valor: 150, metodo: 'saldo', parcelas: 1, bandeira: null, maquininha_id: null, taxa_perc: null }]`
(montar o payload como nos testes de `comanda-tudo-ou-nada-pglite.test.ts`), e confere que o
disponível caiu R$ 150 e que `comandas.desconto` ficou 0 (saldo é pagamento, não desconto).
Rodar de novo: PASS.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/107_pagamento_metodo_saldo.sql supabase/migrations/108_saldo_cliente.sql web/tests/unit/saldo-cliente-108-pglite.test.ts
git commit -m "feat(saldo): tabela de saldo da cliente, uso como forma de pagamento na comanda"
```

---

### Task 2: Regras compartilhadas (`shared/saldo-cliente.ts` e consultas)

**Files:**
- Create: `shared/saldo-cliente.ts`
- Create: `shared/saldo-cliente-consultas.ts`
- Modify: `shared/dominio.ts:2` e `:18-24` (método `saldo`), `shared/comanda-recibo.ts:11`
- Modify: `shared/taxa-reserva.ts:58-66` (adiantado sem teto)
- Test: `web/tests/unit/saldo-cliente.test.ts`

**Interfaces:**
- Consumes: tabela/RPCs da Task 1.
- Produces:
  - `type MetodoCredito = 'dinheiro' | 'pix' | 'credito' | 'debito'`
  - `calcularExpiraEm(pagoEmIso: string, validadeDias: number | null): string | null`
  - `validadePadrao(e: { saldo_expira_ativo: boolean; saldo_validade_dias: number | null }): number | null`
  - `buildCreditoSaldoInsert(p: { empresaId; clienteId; valor; metodo: MetodoCredito | null; validadeDias: number | null; agendamentoOrigemId?: string | null; observacao?: string | null; taxaPerc?: number | null; parcelas?: number; bandeira?: string | null; maquininhaId?: string | null; userId: string }, agoraIso: string): CreditoSaldoInsert | null`
  - `buildAjusteSaldoInsert(p: { empresaId; clienteId; creditoId; valor; observacao: string }): AjusteSaldoInsert`
  - `validarCredito(valor: number): string | null`
  - `saldoParaUsar(disponivel: number, totalAPagar: number): number`
  - `MSG_SALDO_*` (textos)
  - consultas: `carregarSaldoDisponivel(db, clienteId): Promise<number>`, `carregarCreditosCliente(db, clienteId): Promise<CreditoCliente[]>`, `carregarExtratoCliente(db, empresaId, clienteId): Promise<MovimentoSaldo[]>`, `lancarCredito(db, payload)`, `lancarAjuste(db, payload)`, `carregarSaldoEmAberto(db, empresaId): Promise<number>`

- [ ] **Step 1: Teste que falha**

```ts
// web/tests/unit/saldo-cliente.test.ts
import { describe, expect, it } from 'vitest';
import {
  calcularExpiraEm, validadePadrao, buildCreditoSaldoInsert, buildAjusteSaldoInsert,
  validarCredito, saldoParaUsar, MSG_CREDITO_INVALIDO,
} from '@shared/saldo-cliente';
import { validarPagamentoAdiantado } from '@shared/taxa-reserva';
import { PAGAMENTO_METODO_LABEL } from '@shared/dominio';

const AGORA = '2026-12-11T15:00:00.000Z';

describe('saldo-cliente', () => {
  it('validade: soma dias; null = não expira', () => {
    expect(calcularExpiraEm(AGORA, 30)).toBe('2027-01-10T15:00:00.000Z');
    expect(calcularExpiraEm(AGORA, null)).toBeNull();
  });

  it('validade padrão só com a expiração ligada', () => {
    expect(validadePadrao({ saldo_expira_ativo: false, saldo_validade_dias: 90 })).toBeNull();
    expect(validadePadrao({ saldo_expira_ativo: true, saldo_validade_dias: 90 })).toBe(90);
    expect(validadePadrao({ saldo_expira_ativo: true, saldo_validade_dias: null })).toBeNull();
  });

  it('crédito: pago agora, com validade e origem', () => {
    expect(buildCreditoSaldoInsert({
      empresaId: 'e', clienteId: 'c', valor: 300, metodo: 'pix', validadeDias: 30,
      agendamentoOrigemId: 'ag', userId: 'u',
    }, AGORA)).toEqual({
      empresa_id: 'e', cliente_id: 'c', tipo: 'credito', valor: 300, metodo: 'pix',
      parcelas: 1, bandeira: null, maquininha_id: null, taxa_perc: null, valor_liquido: null,
      pago_em: AGORA, expira_em: '2027-01-10T15:00:00.000Z',
      agendamento_origem_id: 'ag', observacao: null, created_by: 'u',
    });
  });

  it('crédito no cartão grava taxa e líquido', () => {
    const p = buildCreditoSaldoInsert({
      empresaId: 'e', clienteId: 'c', valor: 200, metodo: 'credito', validadeDias: null, taxaPerc: 0.05, userId: 'u',
    }, AGORA)!;
    expect([p.taxa_perc, p.valor_liquido]).toEqual([0.05, 190]);
  });

  it('crédito zero não gera linha', () => {
    expect(buildCreditoSaldoInsert({ empresaId: 'e', clienteId: 'c', valor: 0, metodo: null, validadeDias: null, userId: 'u' }, AGORA)).toBeNull();
    expect(validarCredito(0)).toBe(MSG_CREDITO_INVALIDO);
    expect(validarCredito(10)).toBeNull();
  });

  it('ajuste', () => {
    expect(buildAjusteSaldoInsert({ empresaId: 'e', clienteId: 'c', creditoId: 'k', valor: 50, observacao: 'Devolvido' }))
      .toEqual({ empresa_id: 'e', cliente_id: 'c', tipo: 'ajuste', credito_id: 'k', valor: 50, observacao: 'Devolvido' });
  });

  it('comanda usa o menor entre saldo e total', () => {
    expect(saldoParaUsar(300, 150)).toBe(150);
    expect(saldoParaUsar(100, 150)).toBe(100);
    expect(saldoParaUsar(0, 150)).toBe(0);
    expect(saldoParaUsar(50, 0)).toBe(0);
  });

  it('adiantado pode passar do total do atendimento', () => {
    expect(validarPagamentoAdiantado(300, 150)).toBeNull();
    expect(validarPagamentoAdiantado(0, 150)).not.toBeNull();
  });

  it('rótulo do método saldo', () => {
    expect(PAGAMENTO_METODO_LABEL.saldo).toBe('Saldo da cliente');
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/saldo-cliente.test.ts`
Expected: FAIL (`Cannot find module '@shared/saldo-cliente'`).

- [ ] **Step 3: Implementar `shared/saldo-cliente.ts`**

```ts
/**
 * @file saldo-cliente.ts
 * Saldo da cliente (spec docs/specs/2026-12-11-saldo-cliente.md). Regras puras de web e app:
 * crédito (pagamento adiantado), ajuste (correção/devolução, só gestora/dona) e quanto a comanda
 * usa. O uso em si é um pagamento com método 'saldo'; o banco grava o movimento (migration 108).
 */

export type MetodoCredito = 'dinheiro' | 'pix' | 'credito' | 'debito';

export const MSG_CREDITO_INVALIDO = 'Informe o valor pago.';
export const MSG_SALDO_SEM_CLIENTE = 'Para usar saldo, escolha uma cliente cadastrada.';
export const MSG_AJUSTE_ACIMA = 'O valor não pode passar do que resta deste crédito.';
export const ROTULO_SALDO = 'Saldo da cliente';

const DIA_MS = 24 * 60 * 60 * 1000;
const centavos = (v: number) => Math.round(v * 100) / 100;

/** Data de validade do crédito: `pagoEm` + dias. `null` = não expira. */
export function calcularExpiraEm(pagoEmIso: string, validadeDias: number | null): string | null {
  if (validadeDias == null || validadeDias <= 0) return null;
  return new Date(new Date(pagoEmIso).getTime() + validadeDias * DIA_MS).toISOString();
}

/** Validade que cada lançamento traz preenchida, a partir da configuração da empresa. */
export function validadePadrao(e: { saldo_expira_ativo: boolean; saldo_validade_dias: number | null }): number | null {
  return e.saldo_expira_ativo && e.saldo_validade_dias && e.saldo_validade_dias > 0 ? e.saldo_validade_dias : null;
}

export function validarCredito(valor: number): string | null {
  return Number.isFinite(valor) && valor > 0 ? null : MSG_CREDITO_INVALIDO;
}

export type CreditoSaldoInsert = {
  empresa_id: string; cliente_id: string; tipo: 'credito'; valor: number; metodo: MetodoCredito | null;
  parcelas: number; bandeira: string | null; maquininha_id: string | null;
  taxa_perc: number | null; valor_liquido: number | null;
  pago_em: string; expira_em: string | null;
  agendamento_origem_id: string | null; observacao: string | null; created_by: string;
};

/** Linha de crédito, já paga agora. Valor ≤ 0 → null (nenhuma linha). */
export function buildCreditoSaldoInsert(p: {
  empresaId: string; clienteId: string; valor: number; metodo: MetodoCredito | null;
  validadeDias: number | null; agendamentoOrigemId?: string | null; observacao?: string | null;
  taxaPerc?: number | null; parcelas?: number; bandeira?: string | null; maquininhaId?: string | null;
  userId: string;
}, agoraIso: string): CreditoSaldoInsert | null {
  if (validarCredito(p.valor)) return null;
  const cartao = p.metodo === 'credito' || p.metodo === 'debito';
  const taxa = cartao ? (p.taxaPerc ?? null) : null;
  return {
    empresa_id: p.empresaId, cliente_id: p.clienteId, tipo: 'credito', valor: centavos(p.valor),
    metodo: p.metodo,
    parcelas: cartao ? Math.max(1, p.parcelas ?? 1) : 1,
    bandeira: cartao ? (p.bandeira ?? null) : null,
    maquininha_id: cartao ? (p.maquininhaId ?? null) : null,
    taxa_perc: taxa,
    valor_liquido: taxa != null ? centavos(p.valor * (1 - taxa)) : null,
    pago_em: agoraIso,
    expira_em: calcularExpiraEm(agoraIso, p.validadeDias),
    agendamento_origem_id: p.agendamentoOrigemId ?? null,
    observacao: p.observacao?.trim() || null,
    created_by: p.userId,
  };
}

export type AjusteSaldoInsert = {
  empresa_id: string; cliente_id: string; tipo: 'ajuste'; credito_id: string; valor: number; observacao: string;
};

/** Correção/devolução de um crédito (só gestora/dona; a RLS confere). Sai do faturamento na data. */
export function buildAjusteSaldoInsert(p: {
  empresaId: string; clienteId: string; creditoId: string; valor: number; observacao: string;
}): AjusteSaldoInsert {
  return {
    empresa_id: p.empresaId, cliente_id: p.clienteId, tipo: 'ajuste',
    credito_id: p.creditoId, valor: centavos(p.valor), observacao: p.observacao.trim(),
  };
}

/** Quanto a comanda usa de saldo, automaticamente: o menor entre o disponível e o total a pagar. */
export function saldoParaUsar(disponivel: number, totalAPagar: number): number {
  return centavos(Math.max(0, Math.min(disponivel, totalAPagar)));
}

/** Crédito com o restante (RPC saldo_creditos_cliente). */
export type CreditoCliente = {
  credito_id: string; valor: number; restante: number; pago_em: string; expira_em: string | null; vencido: boolean;
};

/** Linha do extrato. */
export type MovimentoSaldo = {
  id: string; tipo: 'credito' | 'uso' | 'ajuste'; valor: number; metodo: string | null;
  pago_em: string | null; expira_em: string | null; created_at: string;
  observacao: string | null; agendamento_origem_id: string | null; credito_id: string | null;
};

/** Data que o extrato mostra: crédito pela data do pagamento, o resto pela data do movimento. */
export function dataMovimento(m: Pick<MovimentoSaldo, 'tipo' | 'pago_em' | 'created_at'>): string {
  return m.tipo === 'credito' && m.pago_em ? m.pago_em : m.created_at;
}

/** Título de cada linha do extrato. */
export function tituloMovimento(m: Pick<MovimentoSaldo, 'tipo' | 'agendamento_origem_id'>): string {
  if (m.tipo === 'credito') return m.agendamento_origem_id ? 'Pago ao agendar' : 'Saldo adicionado';
  if (m.tipo === 'uso') return 'Usado na comanda';
  return 'Correção ou devolução';
}
```

- [ ] **Step 4: Implementar `shared/saldo-cliente-consultas.ts`**

Seguir o tipo `ClienteDb` já usado em `shared/kpis-financeiros-consultas.ts` (importar dele).

```ts
/**
 * @file saldo-cliente-consultas.ts
 * Leituras e gravações do saldo da cliente (web e app). Lança o erro do banco.
 */
import type { ClienteDb } from './kpis-financeiros-consultas';
import type { CreditoCliente, CreditoSaldoInsert, AjusteSaldoInsert, MovimentoSaldo } from './saldo-cliente';

const num = (v: unknown) => Number(v ?? 0);

export async function carregarSaldoDisponivel(db: ClienteDb, clienteId: string): Promise<number> {
  const { data, error } = await db.rpc('saldo_disponivel_cliente', { p_cliente: clienteId });
  if (error) throw error;
  return num(data);
}

export async function carregarCreditosCliente(db: ClienteDb, clienteId: string): Promise<CreditoCliente[]> {
  const { data, error } = await db.rpc('saldo_creditos_cliente', { p_cliente: clienteId });
  if (error) throw error;
  return (data ?? []).map((c: Record<string, unknown>) => ({
    credito_id: String(c.credito_id), valor: num(c.valor), restante: num(c.restante),
    pago_em: String(c.pago_em), expira_em: (c.expira_em as string | null) ?? null, vencido: c.vencido === true,
  }));
}

export async function carregarExtratoCliente(db: ClienteDb, empresaId: string, clienteId: string): Promise<MovimentoSaldo[]> {
  const { data, error } = await db.from('saldo_movimentos')
    .select('id, tipo, valor, metodo, pago_em, expira_em, created_at, observacao, agendamento_origem_id, credito_id')
    .eq('empresa_id', empresaId).eq('cliente_id', clienteId)
    .order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []).map((m: Record<string, unknown>) => ({ ...(m as MovimentoSaldo), valor: num(m.valor) }));
}

export async function lancarCredito(db: ClienteDb, payload: CreditoSaldoInsert): Promise<void> {
  const { error } = await db.from('saldo_movimentos').insert(payload);
  if (error) throw error;
}

export async function lancarAjuste(db: ClienteDb, payload: AjusteSaldoInsert): Promise<void> {
  const { error } = await db.from('saldo_movimentos').insert(payload);
  if (error) throw error;
}

export async function carregarSaldoEmAberto(db: ClienteDb, empresaId: string): Promise<number> {
  const { data, error } = await db.rpc('saldo_clientes_em_aberto', { p_empresa: empresaId });
  if (error) throw error;
  return num(data);
}
```

Se `ClienteDb` não tiver `rpc`, usar `ClienteDbRpc` de `shared/comanda-gravacao.ts` (linha 27)
num tipo união `ClienteDb & ClienteDbRpc`.

- [ ] **Step 5: Método `saldo` e adiantado sem teto**

`shared/dominio.ts`:

```ts
export type PagamentoMetodo  = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'cortesia' | 'saldo';
// ...
export const PAGAMENTO_METODO_LABEL: Record<PagamentoMetodo, string> = {
  dinheiro: 'Dinheiro',
  pix:      'Pix',
  credito:  'Crédito',
  debito:   'Débito',
  cortesia: 'Cortesia',
  saldo:    'Saldo da cliente',
};
```

`shared/comanda-recibo.ts:11`: acrescentar `saldo: 'Saldo da cliente'` ao `METODOS`.

`shared/taxa-reserva.ts`: trocar o comentário das linhas 52-57 e a função:

```ts
/**
 * "Cliente pagou adiantado?" ao agendar. Desde 2026-12-11 o valor vira saldo da cliente
 * (shared/saldo-cliente.ts) e pode passar do total do atendimento (ex.: pagou dois atendimentos).
 */
export const MSG_ADIANTADO_INVALIDO = 'Informe o valor pago adiantado.';

export function validarPagamentoAdiantado(valor: number, _totalAtendimento: number): string | null {
  if (!Number.isFinite(valor) || valor <= 0) return MSG_ADIANTADO_INVALIDO;
  return null;
}
```

Remover `MSG_ADIANTADO_ACIMA_DO_TOTAL` e, com `grep -rn "MSG_ADIANTADO_ACIMA_DO_TOTAL" shared web mobile --include=*.ts --include=*.tsx`,
ajustar quem o usa (testes antigos em `web/tests/unit/taxa-reserva.test.ts`: trocar a expectativa
"recusa acima do total" por "aceita acima do total"). Manter `buildPagamentoAdiantadoInsert`
(exportado, mas as telas deixam de usar na Task 4).

Conferir com `grep -rn "PAGAMENTO_METODO_LABEL\|Record<PagamentoMetodo" web mobile shared` se algum
`Record<PagamentoMetodo, …>` precisa da chave nova (o `tsc` aponta).

- [ ] **Step 6: Rodar os testes**

Run: `cd web; npx vitest run tests/unit/saldo-cliente.test.ts tests/unit/taxa-reserva.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add shared/saldo-cliente.ts shared/saldo-cliente-consultas.ts shared/dominio.ts shared/comanda-recibo.ts shared/taxa-reserva.ts web/tests/unit/saldo-cliente.test.ts web/tests/unit/taxa-reserva.test.ts
git commit -m "feat(saldo): regras compartilhadas do saldo da cliente"
```

---

### Task 3: Faturamento — crédito no mês do pagamento, uso abatido

**Files:**
- Modify: `shared/kpis-financeiros.ts` (cabeçalho de regras; tipos `DadosFinanceiros`/`ReceitasAvulsas`; recorte; receita; taxa de cartão; série mensal; cards de avulsas)
- Modify: `shared/kpis-financeiros-consultas.ts` (`carregarDadosFinanceiros`)
- Test: `web/tests/unit/shared-kpis-saldo.test.ts`

**Interfaces:**
- Consumes: tabela `saldo_movimentos` (Task 1).
- Produces:
  - `type SaldoMovFinRow = { id: string; tipo: 'credito' | 'uso' | 'ajuste'; valor: Valor; pago_em: string | null; created_at: string; valor_liquido: Valor | null }`
  - `DadosFinanceiros.saldoMovimentos: SaldoMovFinRow[]`
  - `ReceitasAvulsas.saldoClientes: number`
  - `dataSaldoMov(m: SaldoMovFinRow): string` e `valorSaldoReceita(m: SaldoMovFinRow): number` (crédito +, uso/ajuste −)

Regra: receita do saldo = Σ créditos (por `pago_em`) − Σ usos − Σ ajustes (por `created_at`).
Taxa de cartão += Σ (crédito.valor − valor_liquido) quando há `valor_liquido`. O pagamento com
método `saldo` em `pagamentos` não tem taxa (`valor_liquido` nulo), então nada muda na taxa de cartão
da comanda. Fechamento importado substitui o mês inteiro, como já faz com as outras avulsas.

- [ ] **Step 1: Teste que falha**

Basear no formato de `web/tests/unit/shared-kpis-financeiros.test.ts` (ler o arquivo para copiar
o `DADOS_VAZIOS`/montagem de `DadosFinanceiros` e os limites `limitesMes`).

```ts
// web/tests/unit/shared-kpis-saldo.test.ts
import { describe, expect, it } from 'vitest';
import { calcularKpisFinanceiros, DADOS_FINANCEIROS_VAZIOS, type SaldoMovFinRow } from '@shared/kpis-financeiros';
import { limitesMes } from '@shared/periodos';

const dez = limitesMes(2026, 12);
const jan = limitesMes(2027, 1);
const movs: SaldoMovFinRow[] = [
  { id: 'c1', tipo: 'credito', valor: 300, pago_em: '2026-12-11T15:00:00Z', created_at: '2026-12-11T15:00:00Z', valor_liquido: 285 },
  { id: 'u1', tipo: 'uso', valor: 150, pago_em: null, created_at: '2026-12-12T15:00:00Z', valor_liquido: null },
  { id: 'u2', tipo: 'uso', valor: 150, pago_em: null, created_at: '2027-01-12T15:00:00Z', valor_liquido: null },
];

describe('KPIs — saldo da cliente', () => {
  it('dezembro: +300 pago, −150 usado', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_FINANCEIROS_VAZIOS, saldoMovimentos: movs }, dez);
    expect(k.avulsas.saldoClientes).toBe(150);
    expect(k.taxaCartao).toBe(15);
  });

  it('janeiro: −150 usado (o atendimento conta pela data dele; o saldo abate)', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_FINANCEIROS_VAZIOS, saldoMovimentos: movs }, jan);
    expect(k.avulsas.saldoClientes).toBe(-150);
  });

  it('ajuste sai do faturamento na data', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_FINANCEIROS_VAZIOS, saldoMovimentos: [
      movs[0], { id: 'a1', tipo: 'ajuste', valor: 100, pago_em: null, created_at: '2026-12-20T15:00:00Z', valor_liquido: null },
    ] }, dez);
    expect(k.avulsas.saldoClientes).toBe(200);
  });
});
```

Os nomes exatos `calcularKpisFinanceiros`, `DADOS_FINANCEIROS_VAZIOS` (o objeto vazio da linha 132),
`k.avulsas` e `k.taxaCartao` devem ser conferidos no arquivo e ajustados no teste se o nome real
for outro.

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/shared-kpis-saldo.test.ts`
Expected: FAIL (`saldoMovimentos` / `saldoClientes` inexistentes).

- [ ] **Step 3: Implementar em `shared/kpis-financeiros.ts`**

Acompanhar cada ponto onde `taxasReserva` aparece (linhas ~12, 81-92, 122, 132, 181, 184, 280,
310, 319-351, 396, 415-430) e acrescentar o saldo ao lado:

```ts
// Cabeçalho de regras, depois do bloco de taxa de reserva:
//  * - Saldo da cliente (decisão do dono, 2026-12-11): crédito conta inteiro pela pago_em; o que a
//  *   comanda pagou com saldo (pagamentos.metodo 'saldo' → saldo_movimentos 'uso') e os ajustes
//  *   saem pela created_at. O atendimento continua contando pela data dele. Taxa de cartão do
//  *   crédito = valor − valor_liquido.

/** Movimento do saldo da cliente (saldo_movimentos). */
export type SaldoMovFinRow = {
  id: string; tipo: 'credito' | 'uso' | 'ajuste'; valor: Valor;
  pago_em: string | null; created_at: string; valor_liquido: Valor | null;
};
export function dataSaldoMov(m: SaldoMovFinRow): string {
  return m.tipo === 'credito' && m.pago_em ? m.pago_em : m.created_at;
}
export function valorSaldoReceita(m: SaldoMovFinRow): number {
  const v = num(m.valor);
  return m.tipo === 'credito' ? v : -v;
}

// DadosFinanceiros: acrescentar   saldoMovimentos: SaldoMovFinRow[];
// Objeto vazio (linha ~132):       saldoMovimentos: [],
// ReceitasAvulsas (linha ~181):    saldoClientes: number;
// AVULSAS_ZERADAS (linha ~184):    saldoClientes: 0
// Recorte por período (linha ~280):
//   saldoMovimentos: d.saldoMovimentos.filter(m => contemInstante(l, dataSaldoMov(m))),
// Receita do período (linha ~310):
//   const receitaSaldo = d.saldoMovimentos.reduce((s, m) => s + valorSaldoReceita(m), 0);
//   (somar receitaSaldo onde receitaTaxasReserva é somada no bruto)
// Taxa de cartão: somar
//   d.saldoMovimentos.filter(m => m.tipo === 'credito' && m.valor_liquido != null)
//     .reduce((s, m) => s + num(m.valor) - num(m.valor_liquido), 0)
//   no mesmo lugar em que Σ (pagamentos.valor − valor_liquido) é calculado.
// Série mensal (linhas ~319-351): const saldoMes: Record<string, number> = {};
//   d.saldoMovimentos.forEach(m => somarEm(saldoMes, chaveMesBRT(dataSaldoMov(m)), valorSaldoReceita(m)));
//   incluir saldoMes no for (const m of [vendasMes, extrasMes, cancMes, reservaMes, saldoMes]) e
//   avulsas.saldoClientes += saldoMes[k] ?? 0;
// Arredondamento (linha ~396): saldoClientes: arredondar(avulsas.saldoClientes),
// Cards (linhas ~415-430): o id ganha 'saldoClientes' e a lista ganha
//   { id: 'saldoClientes', rotulo: 'Saldo de clientes', valor: a.saldoClientes, sub: 'pago adiantado, menos o usado' },
```

(Os trechos acima são as linhas a acrescentar; os nomes de funções auxiliares `num`, `somarEm`,
`arredondar`, `contemInstante`, `chaveMesBRT` já existem no arquivo.)

- [ ] **Step 4: Carregar os movimentos em `carregarDadosFinanceiros`**

```ts
const COLUNAS_SALDO_FIN = 'id, tipo, valor, pago_em, created_at, valor_liquido';

// dentro do Promise.all de carregarDadosFinanceiros, nova entrada:
buscarTodasOuLancar<SaldoMovFinRow>((de, ate) => db.from('saldo_movimentos')
  .select(COLUNAS_SALDO_FIN)
  .eq('empresa_id', empresaId)
  .or(`and(tipo.eq.credito,pago_em.gte.${l.startIso},pago_em.lte.${l.endIso}),and(tipo.neq.credito,created_at.gte.${l.startIso},created_at.lte.${l.endIso})`)
  .order('created_at').order('id')
  .range(de, ate)),
```

Sem a migration 108 (tabela ausente, erro `42P01`/`PGRST205`), devolver `[]` em vez de lançar,
seguindo o padrão já usado no arquivo para colunas/tabelas novas (`buscarComDescontoRateado`).
Incluir `saldoMovimentos` no objeto de retorno.

- [ ] **Step 5: Rodar testes de KPIs**

Run: `cd web; npx vitest run tests/unit/shared-kpis-saldo.test.ts tests/unit/shared-kpis-financeiros.test.ts tests/unit/shared-kpis-financeiros-consultas.test.ts tests/unit/shared-kpis-financeiros-series.test.ts tests/unit/shared-kpis-financeiros-fase2b.test.ts tests/unit/shared-kpis-servicos-extras.test.ts`
Expected: PASS (os antigos podem precisar de `saldoMovimentos: []` nas fixtures — acrescentar).

- [ ] **Step 6: Commit**

```bash
git add shared/kpis-financeiros.ts shared/kpis-financeiros-consultas.ts web/tests/unit/shared-kpis-saldo.test.ts web/tests/unit/fixtures web/tests/unit/shared-kpis-*.test.ts
git commit -m "feat(saldo): faturamento conta o saldo no mês do pagamento"
```

---

### Task 4: Configurações e agendamento (web e app)

**Files:**
- Modify: `web/app/(app)/configuracoes/page.tsx` (bloco da taxa de reserva)
- Modify: `mobile/app/(empresa)/configuracoes.tsx:173-225, 411-413`
- Modify: `mobile/types/index.ts:58-60` (+ tipo da empresa no web, se houver em `web/types/index.ts`)
- Modify: `web/components/PagamentoAdiantadoCampo.tsx`
- Modify: `web/app/(app)/agenda/page.tsx:437-528, 800-830, 897, 1345`
- Modify: `web/app/(app)/clientes/[id]/page.tsx` (também usa o campo de adiantado — ver `grep -n "PagamentoAdiantadoCampo\|buildPagamentoAdiantadoInsert"`)
- Modify: `mobile/app/(empresa)/novo-agendamento.tsx:207-211, 485-507, 630-632, 747-760, 1248-1305`
- Test: `web/tests/unit/saldo-cliente-telas.test.ts`

**Interfaces:**
- Consumes: `buildCreditoSaldoInsert`, `validadePadrao`, `lancarCredito`, `carregarSaldoDisponivel` (Task 2).

- [ ] **Step 1: Teste de varredura (padrão dos testes de paridade do projeto)**

```ts
// web/tests/unit/saldo-cliente-telas.test.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = join(process.cwd(), '..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');
const AGENDA_WEB = ler('web/app/(app)/agenda/page.tsx');
const AGENDA_APP = ler('mobile/app/(empresa)/novo-agendamento.tsx');
const CONFIG_WEB = ler('web/app/(app)/configuracoes/page.tsx');
const CONFIG_APP = ler('mobile/app/(empresa)/configuracoes.tsx');

describe('Saldo da cliente — telas', () => {
  it('agendamento grava o adiantado como crédito de saldo (web e app)', () => {
    for (const f of [AGENDA_WEB, AGENDA_APP]) {
      expect(f).toContain('buildCreditoSaldoInsert');
      expect(f).not.toContain('buildPagamentoAdiantadoInsert');
    }
  });
  it('agendamento mostra o saldo disponível da cliente (web e app)', () => {
    for (const f of [AGENDA_WEB, AGENDA_APP]) expect(f).toContain('carregarSaldoDisponivel');
  });
  it('configurações têm a expiração do saldo (web e app)', () => {
    for (const f of [CONFIG_WEB, CONFIG_APP]) {
      expect(f).toContain('saldo_expira_ativo');
      expect(f).toContain('saldo_validade_dias');
    }
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts`
Expected: FAIL.

- [ ] **Step 3: Configurações**

Nas duas telas, logo depois do bloco da taxa de reserva, um bloco "Saldo de cliente":
- interruptor "Saldo de cliente expira?" (`saldo_expira_ativo`)
- com ele ligado, campo numérico "Validade (dias)" (`saldo_validade_dias`, inteiro > 0, padrão 90)
- texto de ajuda: "Vale para os próximos lançamentos. Cada lançamento pode ter outra validade."
- salvar junto com os campos da taxa de reserva (mesma permissão `config.taxas`), gravando
  `saldo_validade_dias: saldo_expira_ativo ? dias : null`.
- validação: ligado sem dias válidos → "Informe a validade em dias."
- incluir as duas colunas no select da empresa ativa (web e app) e nos tipos.

- [ ] **Step 4: Campo do adiantado (web)**

Em `PagamentoAdiantadoCampo.tsx`, trocar o texto de ajuda e acrescentar a validade:

```tsx
export function PagamentoAdiantadoCampo({ ligado, onLigado, valor, onValor, metodo, onMetodo, total, inputClass,
  validadeDias, onValidadeDias, saldoDisponivel }: {
  // ...props atuais...
  /** Dias de validade do crédito; null = não expira. */
  validadeDias: number | null;
  onValidadeDias: (d: number | null) => void;
  /** Saldo que a cliente já tem (antes deste pagamento). */
  saldoDisponivel: number;
}) {
  const pago = parseValorBR(valor);
  const saldoFinal = saldoDisponivel + (pago > 0 ? pago : 0);
  // ...
  <p className="text-[11px] text-text-3 mt-1">
    {total <= 0
      ? 'Escolha o serviço: o valor é preenchido com o total do atendimento.'
      : `Vira saldo da cliente: ${formatarMoeda(saldoFinal)} no total. A comanda usa o saldo automaticamente.`}
  </p>
  // depois dos botões de forma de pagamento:
  <label className="flex items-center gap-2 mt-2 text-[12px] text-text-2">
    <input type="checkbox" checked={validadeDias == null}
      onChange={e => onValidadeDias(e.target.checked ? null : 90)}
      className="w-4 h-4 rounded border-border accent-primary"/>
    Não expira
  </label>
  {validadeDias != null && (
    <input type="number" min={1} value={validadeDias} aria-label="Validade do saldo em dias"
      onChange={e => onValidadeDias(Math.max(1, Number(e.target.value) || 1))}
      className={`${inputClass} mt-1 w-28`}/>
  )}
```

Acima do campo (fora do `ligado`), quando `saldoDisponivel > 0`, mostrar uma linha
"Saldo disponível: R$ X" — também quando o interruptor está desligado.

- [ ] **Step 5: Agenda web e ficha da cliente web**

Em `agenda/page.tsx` (e no fluxo de agendamento de `clientes/[id]/page.tsx`):
- estado novo `validadeAdiantado` iniciado com `validadePadrao(empresa)` e `saldoCliente`
  carregado com `carregarSaldoDisponivel(supabase, clienteId)` sempre que a cliente muda
  (`useEffect` com contador de requisição, como os outros carregamentos da tela; erro → 0 e sem quebrar).
- remover a validação "não pode passar do total" (já resolvida na Task 2) — manter a chamada a
  `validarPagamentoAdiantado`.
- trocar o bloco das linhas ~818-829 por:

```ts
if (pagouAdiantado && clienteId) {
  const credito = buildCreditoSaldoInsert({
    empresaId, clienteId, valor: parseValorBR(valorAdiantado), metodo: metodoAdiantado === 'cortesia' ? null : metodoAdiantado,
    validadeDias: validadeAdiantado, agendamentoOrigemId: agId, userId: user.id,
  }, new Date().toISOString());
  if (credito) {
    try { await lancarCredito(supabase, credito); }
    catch (e) {
      console.error('Erro ao registrar saldo:', e);
      setAvisoTaxaReserva('Agendamento criado, mas o pagamento adiantado não entrou no saldo. Adicione na ficha da cliente.');
    }
  }
} else if (aplicarTaxaReserva) { /* inalterado */ }
```

(`user.id` = o usuário logado já disponível na tela; conferir o nome da variável.)
- Agendamento sem cliente cadastrada: esconder o campo "Cliente pagou adiantado?"
  (saldo precisa de cliente).
- A taxa de cartão do crédito no cartão: calcular com a mesma função que a taxa de reserva usa
  hoje para `metodo` cartão; se não houver, gravar `taxaPerc: null` e registrar como pendência.

- [ ] **Step 6: Novo agendamento no app**

Mesmas mudanças do Step 5 em `mobile/app/(empresa)/novo-agendamento.tsx` (linhas indicadas no
cabeçalho da task): estado da validade, saldo disponível ao escolher a cliente, `Switch` "Não
expira" + campo de dias, texto "Vira saldo da cliente", e o `insert` em `taxas_reserva` das linhas
~747-760 trocado por `lancarCredito`.

- [ ] **Step 7: Testes + tipos**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts tests/unit/taxas-atendimento-telas.test.ts; npx tsc --noEmit`
Run: `cd mobile; npx tsc --noEmit`
Expected: PASS e zero erros. Testes antigos que exigem `buildPagamentoAdiantadoInsert` nas telas
devem ser atualizados para `buildCreditoSaldoInsert`.

- [ ] **Step 8: Commit**

```bash
git add web/app web/components mobile/app mobile/types web/tests/unit
git commit -m "feat(saldo): adiantado do agendamento vira saldo; expiração nas configurações"
```

---

### Task 5: Comanda usa o saldo (web e app)

**Files:**
- Modify: `web/app/(app)/comanda/page.tsx` (carga da reserva ~421-516; resumo ~1240-1245; splits; fechamento e edição)
- Modify: `mobile/app/(empresa)/nova-comanda.tsx` (~384-451; ~941-946; splits; fechamento e edição)
- Test: acrescentar em `web/tests/unit/saldo-cliente-telas.test.ts`

**Interfaces:**
- Consumes: `carregarSaldoDisponivel`, `saldoParaUsar`, `ROTULO_SALDO`, `MSG_SALDO_SEM_CLIENTE` (Task 2); método `saldo` aceito pelo banco (Task 1).

Comportamento:
- Com cliente cadastrada e saldo > 0, a comanda carrega o saldo junto com as taxas de reserva e
  mostra "Saldo da cliente: R$ X disponível".
- Ao abrir uma comanda nova, cria automaticamente um split `{ metodo: 'saldo', valor: saldoParaUsar(saldo, total) }`
  como **primeiro** split; o restante vai para os splits normais. O valor do split de saldo é
  editável, limitado a `min(saldo, total)`; botão "Não usar saldo" remove o split.
- Mudou o total (item, desconto)? O split de saldo é recalculado enquanto a pessoa não editou o valor
  à mão (mesma ideia do `adiantadoEditado`).
- Na edição de comanda fechada, o disponível exibido = `saldo atual + saldo já usado nesta comanda`
  (soma dos splits reabertos com `metodoGravado === 'saldo'`).
- `saldo` nunca aparece nos botões de forma de pagamento comuns e não tem maquininha/parcelas.
- Comanda sem cliente: sem split de saldo.
- Caminho antigo (`via: 'antigo'`, sem a RPC): não oferecer saldo.
- Erro do banco "Saldo da cliente insuficiente" aparece como mensagem da comanda (já sai por
  `mensagemFalhaGravacao`); depois do erro, recarregar o saldo.
- Recibo: a linha do split mostra "Saldo da cliente".

- [ ] **Step 1: Teste de varredura (falha)**

```ts
const COMANDA_WEB = ler('web/app/(app)/comanda/page.tsx');
const COMANDA_APP = ler('mobile/app/(empresa)/nova-comanda.tsx');

describe('Saldo da cliente — comanda', () => {
  it('carrega o saldo e cria o split de saldo (web e app)', () => {
    for (const f of [COMANDA_WEB, COMANDA_APP]) {
      expect(f).toContain('carregarSaldoDisponivel');
      expect(f).toContain('saldoParaUsar');
      expect(f).toMatch(/metodo:\s*'saldo'/);
      expect(f).toContain('Não usar saldo');
    }
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts`
Expected: FAIL no novo `describe`.

- [ ] **Step 3: Web — estado e carga**

```ts
const [saldoCliente, setSaldoCliente] = useState(0);
const [saldoEditado, setSaldoEditado] = useState(false);
// junto da carga de taxas_reserva (mesmo contador de requisição):
const saldo = clienteCadastrada ? await carregarSaldoDisponivel(supabase, clienteId).catch(() => 0) : 0;
setSaldoCliente(saldo);
```

- [ ] **Step 4: Web — split automático**

```ts
const totalAntesDoSaldo = Math.max(subtotal - descontoN - descontoReservaAplicado, 0);
const saldoUsavel = saldoCliente + splitsReabertosSaldo; // edição: o já usado nesta comanda volta ao disponível
useEffect(() => {
  if (saldoEditado || !podeUsarSaldo) return;
  const valor = saldoParaUsar(saldoUsavel, totalAntesDoSaldo);
  setSplits(atual => {
    const semSaldo = atual.filter(s => s.metodo !== 'saldo');
    return valor > 0 ? [{ metodo: 'saldo', valor: valorParaCampo(valor) }, ...semSaldo] : semSaldo;
  });
}, [saldoUsavel, totalAntesDoSaldo, saldoEditado, podeUsarSaldo]);
```

(`podeUsarSaldo` = cliente cadastrada && RPC disponível; `valorParaCampo` é a função já usada
para escrever valores nos campos — conferir o nome na tela.) A linha do split de saldo mostra
`ROTULO_SALDO`, o campo de valor com teto `saldoParaUsar(saldoUsavel, totalAntesDoSaldo)` e o
botão "Não usar saldo" (`setSaldoEditado(true)` + remove o split).

- [ ] **Step 5: App — mesmas mudanças em `nova-comanda.tsx`**

Repetir os Steps 3 e 4 com os componentes do app (o mesmo `useEffect`, a linha de split com
`TouchableOpacity` "Não usar saldo").

- [ ] **Step 6: Verificar o payload**

`montarPagamentosPayload` já passa `metodo` adiante; conferir que `taxaDoSplit` devolve `null`
para `saldo` (não é cartão). Se `montarPagamentos` recusar método desconhecido, acrescentar
`saldo` à lista aceita em `shared/comanda-fechamento.ts`, com teste em
`web/tests/unit/comanda-fechamento.test.ts`:

```ts
it('split de saldo vai sem taxa e sem maquininha', () => {
  const linhas = montarPagamentos([{ metodo: 'saldo', valor: 150 }], { empresaId: 'e', config: CONFIG_VAZIA, total: 150 });
  expect(linhas[0]).toMatchObject({ metodo: 'saldo', valor: 150, taxa_perc: null, valor_liquido: null, maquininha_id: null });
});
```

(`CONFIG_VAZIA` = a config de cartões vazia já usada nesse arquivo de teste.)

- [ ] **Step 7: Testes + tipos**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts tests/unit/comanda-fechamento.test.ts tests/unit/comanda-gravacao.test.ts; npx tsc --noEmit`
Run: `cd mobile; npx tsc --noEmit`
Expected: PASS, zero erros.

- [ ] **Step 8: Commit**

```bash
git add web/app/(app)/comanda mobile/app/(empresa)/nova-comanda.tsx shared/comanda-fechamento.ts web/tests/unit
git commit -m "feat(saldo): comanda usa o saldo da cliente como forma de pagamento"
```

---

### Task 6: Ficha da cliente — saldo, extrato, adicionar e devolver (web e app)

**Files:**
- Create: `web/components/SaldoCliente.tsx`
- Create: `mobile/components/SaldoCliente.tsx`
- Modify: `web/app/(app)/clientes/[id]/page.tsx`, `mobile/app/(empresa)/cliente/[id].tsx`
- Modify: `shared/clientes-consultas.ts:25, 181, 238` (histórico: item `saldo`)
- Test: acrescentar em `web/tests/unit/saldo-cliente-telas.test.ts`

**Interfaces:**
- Consumes: `carregarCreditosCliente`, `carregarExtratoCliente`, `lancarCredito`, `lancarAjuste`,
  `buildCreditoSaldoInsert`, `buildAjusteSaldoInsert`, `validadePadrao`, `tituloMovimento`,
  `dataMovimento`, `MSG_AJUSTE_ACIMA` (Task 2).
- Produces: `<SaldoCliente empresaId clienteId podeAjustar validadePadraoDias onMudou />` (web e app, mesmas props).

Comportamento:
- Cartão "Saldo": valor disponível grande; abaixo, "Vence em DD/MM: R$ X" para o crédito com
  validade mais próxima (se houver).
- Botão "Adicionar saldo" (qualquer membro que vê a ficha): modal com valor, forma de pagamento
  (Pix, Dinheiro, Crédito, Débito), validade (dias / "Não expira", pré-preenchida pela empresa),
  observação opcional. Salva com `lancarCredito`.
- Extrato (até 200 linhas, mais recentes primeiro): data (`dataMovimento`), título
  (`tituloMovimento`), valor (+ verde para crédito, − para uso/ajuste), "Vencido" para crédito
  vencido com restante > 0.
- Gestora/dona (`podeAjustar`): em cada crédito com restante > 0, ação "Devolver ou corrigir":
  valor (≤ restante, senão `MSG_AJUSTE_ACIMA`) e motivo obrigatório. Salva com `lancarAjuste`.
  Texto do modal: "O valor sai do saldo e do faturamento de hoje. A devolução do dinheiro à cliente é feita por fora."
- Estados: carregando (skeleton `<Sk>` no web), erro com "Tentar de novo", vazio ("Sem saldo.").
- Histórico da cliente (`clientes-consultas.ts`): créditos entram como item `tipo: 'saldo'`,
  título "Saldo adicionado", com valor e método (o uso já aparece pela comanda).

- [ ] **Step 1: Teste de varredura (falha)**

```ts
describe('Saldo da cliente — ficha', () => {
  it('ficha mostra o cartão de saldo (web e app)', () => {
    expect(ler('web/app/(app)/clientes/[id]/page.tsx')).toContain('<SaldoCliente');
    expect(ler('mobile/app/(empresa)/cliente/[id].tsx')).toContain('<SaldoCliente');
  });
  it('componentes lançam crédito e ajuste', () => {
    for (const p of ['web/components/SaldoCliente.tsx', 'mobile/components/SaldoCliente.tsx']) {
      const f = ler(p);
      expect(f).toContain('lancarCredito');
      expect(f).toContain('lancarAjuste');
      expect(f).toContain('Não expira');
    }
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts`
Expected: FAIL.

- [ ] **Step 3: `web/components/SaldoCliente.tsx`**

Componente client (`'use client'`, `createClient()` no nível do módulo) com:
`useEffect` que carrega `Promise.all([carregarCreditosCliente, carregarExtratoCliente])`;
estado `modal: null | 'adicionar' | { ajustar: CreditoCliente }`; formulários usando as classes de
input da ficha (`inputClass` recebido por prop ou o mesmo padrão `bm-input` da tela); ao salvar,
recarrega e chama `onMudou()`. Disponível = soma de `restante` dos créditos não vencidos.
Valores com `formatarMoeda`, datas com `date-fns` `format(…, 'dd/MM/yyyy')`. Seguir o visual
dos cartões da ficha (direção "Fichário").

- [ ] **Step 4: `mobile/components/SaldoCliente.tsx`**

Mesmo comportamento em React Native (`Modal`, `TextInput`, `Switch` "Não expira"), cores do tema
(`useTema`/paleta usada nas outras telas do app, com modo escuro).

- [ ] **Step 5: Encaixar nas fichas**

Web: dentro de `clientes/[id]/page.tsx`, abaixo do resumo da cliente, `<SaldoCliente empresaId={empresaId}
clienteId={id} podeAjustar={isGestorOuOwner} validadePadraoDias={validadePadrao(empresa)} onMudou={recarregarHistorico} />`.
App: o mesmo em `cliente/[id].tsx`.

- [ ] **Step 6: Histórico**

`shared/clientes-consultas.ts`: acrescentar `'saldo'` ao union da linha 25, ler os créditos
(`saldo_movimentos` com `tipo = 'credito'` da cliente) no mesmo `Promise.all` das taxas, mapear
para `{ tipo: 'saldo', id, data: pago_em, valor, status: 'pago', metodo }` e título
"Saldo adicionado" na função da linha 238. Conferir no teste existente do histórico.

- [ ] **Step 7: Testes + tipos**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts; npx tsc --noEmit`
Run: `cd mobile; npx tsc --noEmit`
Expected: PASS, zero erros.

- [ ] **Step 8: Commit**

```bash
git add web/components/SaldoCliente.tsx mobile/components/SaldoCliente.tsx web/app/(app)/clientes mobile/app/(empresa)/cliente shared/clientes-consultas.ts web/tests/unit
git commit -m "feat(saldo): saldo e extrato na ficha da cliente"
```

---

### Task 7: Financeiro — "Saldo de clientes em aberto" (web e app)

**Files:**
- Modify: `web/app/(app)/financeiro/page.tsx` (cards de resumo)
- Modify: a tela de financeiro do app (`grep -rln "carregarDadosFinanceiros" mobile/app`)
- Test: acrescentar em `web/tests/unit/saldo-cliente-telas.test.ts`

**Interfaces:**
- Consumes: `carregarSaldoEmAberto` (Task 2); card `saldoClientes` das avulsas (Task 3, aparece sozinho onde a lista de avulsas é renderizada).

- [ ] **Step 1: Teste (falha)**

```ts
it('financeiro mostra o saldo de clientes em aberto (web e app)', () => {
  expect(ler('web/app/(app)/financeiro/page.tsx')).toContain('carregarSaldoEmAberto');
  // caminho do app conferido no grep do cabeçalho da task:
  expect(ler(FINANCEIRO_APP)).toContain('carregarSaldoEmAberto');
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

Nas duas telas, carregar `carregarSaldoEmAberto(supabase, empresaId)` no mesmo `Promise.all` da
carga (erro → card escondido, sem quebrar a tela) e mostrar um card "Saldo de clientes em aberto"
com o valor e o texto "Já recebido; ainda falta atender". Não depende do período selecionado
(é o saldo de hoje) — dizer isso no rótulo: "hoje".

- [ ] **Step 4: Testes + tipos e commit**

Run: `cd web; npx vitest run tests/unit/saldo-cliente-telas.test.ts; npx tsc --noEmit` e `cd mobile; npx tsc --noEmit`
Expected: PASS, zero erros.

```bash
git add web/app/(app)/financeiro mobile/app web/tests/unit/saldo-cliente-telas.test.ts
git commit -m "feat(saldo): saldo de clientes em aberto no financeiro"
```

---

### Task 8: Entrega — suíte completa, verificação visual, documentação

**Files:**
- Modify: `CLAUDE.md` (Decisões do dono + Problemas conhecidos)
- Modify: `PRODUCT.md:31`
- Modify: `README.md` (seção de funcionalidades, se listar o pagamento adiantado)

- [ ] **Step 1: Suíte completa**

Run: `cd web; npx vitest run; npx tsc --noEmit` e `cd mobile; npx tsc --noEmit`
Expected: tudo PASS, zero erros de tipo.

- [ ] **Step 2: Verificação visual (web/PWA)**

Com o dev server (`preview_start`), percorrer: Configurações → ligar expiração 30 dias;
Agenda → novo agendamento com "Cliente pagou adiantado?" R$ 300 (conferir "Saldo disponível");
Comanda do atendimento → split "Saldo da cliente" R$ 150, total coberto; Ficha da cliente →
saldo R$ 150 e extrato; Financeiro → card "Saldo de clientes" e "em aberto". Conferir em largura
de celular (375px) que nenhum texto é cortado com "…". Aplicar as migrations 107 e 108 no banco de
desenvolvimento antes (pedir ao dono se não houver acesso).

- [ ] **Step 3: Documentação**

`CLAUDE.md`, em "Decisões do dono":

```md
- Pagamento adiantado vira saldo da cliente (crédito livre, consumido na comanda, expiração opcional); conta no faturamento no mês do pagamento e o uso é abatido na data do uso (2026-12-11).
```

`PRODUCT.md:31`: "Pagamento adiantado vira saldo da cliente; cancelar o atendimento deixa o valor no saldo. Adiantados de antes de 2026-12-11 continuam retidos no cancelamento."

"Problemas conhecidos" (registrar o que ficou de fora, por exemplo):
- RLS de leitura de `saldo_movimentos` é por empresa: profissional com Financeiro vê o saldo de todas as clientes.
- Validade em UTC (pago_em + dias), não fim do dia em Brasília.
- Venda avulsa não aceita saldo.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md PRODUCT.md README.md
git commit -m "docs(saldo): decisões e pendências do saldo da cliente"
```
