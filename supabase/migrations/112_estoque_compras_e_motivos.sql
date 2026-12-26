-- ============================================================
-- MIGRATION 112 — Compras de estoque e motivo das saídas
--
-- POR QUÊ
--   1) A entrada de estoque não guardava quanto custou nem virava despesa: a mesma compra era
--      digitada duas vezes (Estoque e Financeiro) ou o gasto ficava de fora.
--   2) A saída manual tinha só um texto livre: não dava para saber quanto foi material de
--      atendimento, limpeza ou perda.
--
-- O QUE FAZ
--   - estoque_compras: uma linha por compra (o id vem da tela: repetir o envio não duplica).
--   - estoque_movimentos: motivo_tipo (saída manual), valor_custo e compra_id.
--     valor_custo da saída = quantidade x custo do produto NA HORA (trigger, vale também para
--     venda e comanda); o da entrada de compra = valor pago pelo item.
--   - despesas.compra_estoque_id: liga a despesa à compra.
--   - registrar_compra_estoque(jsonb): tudo ou nada — cadastra produto novo, dá entrada, recalcula
--     o custo médio e lança a despesa (paga, a pagar ou parcelada). 'registrada' = a despesa já
--     está no Financeiro: não lança de novo.
--   - registrar_saida_estoque(...): a movimentar_estoque (088) com o motivo estruturado. A 088
--     continua igual (nunca mudar a assinatura dela).
--   - SECURITY INVOKER: valem as policies de sempre. Mesma trava por produto da 087/088, sempre em
--     ordem de id. Venda não é motivo de saída manual: ficaria fora do faturamento.
--
-- Idempotente. Aplicar depois da 111.
--
-- Rollback:
--   drop function if exists public.registrar_compra_estoque(jsonb);
--   drop function if exists public.registrar_saida_estoque(uuid, numeric, text, text);
--   drop trigger if exists trg_estoque_movimento_custo on public.estoque_movimentos;
--   drop function if exists public.fn_estoque_movimento_custo();
--   alter table public.despesas drop column if exists compra_estoque_id;
--   alter table public.estoque_movimentos drop column if exists motivo_tipo,
--     drop column if exists valor_custo, drop column if exists compra_id;
--   drop table if exists public.estoque_compras;
--   notify pgrst, 'reload schema';
-- ============================================================

-- ── 1. Esquema ────────────────────────────────────────────────
create table if not exists public.estoque_compras (
  id          uuid primary key,
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  data_compra date not null,
  fornecedor  text,
  valor_total numeric(10,2) not null check (valor_total >= 0),
  pagamento   text not null check (pagamento in ('pago', 'depois', 'parcelado', 'registrada')),
  criado_por  uuid references public.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists idx_estoque_compras_empresa on public.estoque_compras (empresa_id, data_compra);

alter table public.estoque_compras enable row level security;
drop policy if exists "estoque_compras: estoque ve" on public.estoque_compras;
create policy "estoque_compras: estoque ve" on public.estoque_compras for select
  using (tem_permissao(empresa_id, 'estoque.acessar'));
drop policy if exists "estoque_compras: estoque insere" on public.estoque_compras;
create policy "estoque_compras: estoque insere" on public.estoque_compras for insert
  with check (tem_permissao(empresa_id, 'estoque.acessar'));

alter table public.estoque_movimentos
  add column if not exists motivo_tipo text,
  add column if not exists valor_custo numeric(12,2),
  add column if not exists compra_id   uuid references public.estoque_compras(id) on delete set null;

alter table public.estoque_movimentos drop constraint if exists estoque_movimentos_motivo_tipo_check;
alter table public.estoque_movimentos add constraint estoque_movimentos_motivo_tipo_check
  check (motivo_tipo is null or motivo_tipo in (
    'atendimento', 'limpeza', 'teste', 'uso_pessoal', 'brinde',
    'vencido', 'quebrado', 'sumiu', 'devolucao', 'outro'));

alter table public.despesas
  add column if not exists compra_estoque_id uuid references public.estoque_compras(id) on delete set null;
create index if not exists idx_despesas_compra_estoque
  on public.despesas (compra_estoque_id) where compra_estoque_id is not null;

-- ── 2. Custo de cada saída, no preço da hora ──────────────────
create or replace function public.fn_estoque_movimento_custo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.tipo = 'saida' and new.valor_custo is null then
    select round(new.quantidade * coalesce(pr.preco_custo, 0), 2) into new.valor_custo
      from public.produtos pr where pr.id = new.produto_id;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_estoque_movimento_custo() from public, anon, authenticated;

drop trigger if exists trg_estoque_movimento_custo on public.estoque_movimentos;
create trigger trg_estoque_movimento_custo
  before insert on public.estoque_movimentos
  for each row execute function public.fn_estoque_movimento_custo();

-- ── 3. Saída com motivo ───────────────────────────────────────
create or replace function public.registrar_saida_estoque(
  p_produto uuid,
  p_quantidade numeric,
  p_motivo_tipo text,
  p_motivo text
) returns numeric
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_empresa uuid;
  v_nome    text;
  v_unidade text;
  v_saldo   numeric;
  v_ativo   boolean;
  v_qtd     numeric := round(p_quantidade, 3);
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if p_motivo_tipo = 'venda' then
    raise exception 'Venda se registra em Vendas ou na comanda, para entrar no faturamento.';
  end if;
  if p_motivo_tipo is null or p_motivo_tipo not in (
    'atendimento', 'limpeza', 'teste', 'uso_pessoal', 'brinde',
    'vencido', 'quebrado', 'sumiu', 'devolucao', 'outro') then
    raise exception 'Escolha o motivo da saída.';
  end if;
  if p_motivo_tipo = 'outro' and v_motivo is null then
    raise exception 'Escreva o motivo da saída.';
  end if;
  if v_qtd is null or v_qtd <= 0 then
    raise exception 'Informe uma quantidade maior que zero.';
  end if;
  if v_qtd > 9999999.999 then
    raise exception 'Quantidade grande demais.';
  end if;

  select pr.empresa_id into v_empresa from public.produtos pr where pr.id = p_produto;
  if not found then
    raise exception 'Produto não encontrado.';
  end if;
  if not tem_permissao(v_empresa, 'estoque.acessar') then
    raise exception 'Você não tem permissão para movimentar o estoque.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('venda_estoque:' || p_produto::text, 0));

  -- Relido depois da trava (como na 088): enxerga o saldo de quem gravou antes.
  select pr.nome, pr.unidade, pr.estoque_atual, pr.ativo into v_nome, v_unidade, v_saldo, v_ativo
    from public.produtos pr where pr.id = p_produto;
  if coalesce(v_ativo, true) = false then
    raise exception 'Produto inativo: %.', v_nome;
  end if;
  if coalesce(v_saldo, 0) < v_qtd then
    raise exception 'Estoque insuficiente: % (restam % %)',
      v_nome, replace(trim_scale(coalesce(v_saldo, 0))::text, '.', ','), coalesce(v_unidade, 'un');
  end if;

  insert into public.estoque_movimentos (empresa_id, produto_id, tipo, quantidade, motivo, motivo_tipo)
  values (v_empresa, p_produto, 'saida', v_qtd, v_motivo, p_motivo_tipo);

  select pr.estoque_atual into v_saldo from public.produtos pr where pr.id = p_produto;
  return coalesce(v_saldo, 0);
end;
$$;

revoke all on function public.registrar_saida_estoque(uuid, numeric, text, text) from public, anon;
grant execute on function public.registrar_saida_estoque(uuid, numeric, text, text) to authenticated;

-- ── 4. Compra: entrada + custo médio + despesa ────────────────
-- p_compra: { id, empresa_id, data, fornecedor, pagamento, vencimento, parcelas,
--             itens: [{ produto_id, quantidade, valor } | { nome, categoria, unidade, tipo, quantidade, valor }] }
-- `valor` é o total pago pelo item (não o unitário). Devolve { repetida, valor_total, produtos: [ids] }.
create or replace function public.registrar_compra_estoque(p_compra jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id         uuid := (p_compra->>'id')::uuid;
  v_empresa    uuid := (p_compra->>'empresa_id')::uuid;
  v_hoje       date := (now() at time zone 'America/Sao_Paulo')::date;
  v_data       date := coalesce((p_compra->>'data')::date, (now() at time zone 'America/Sao_Paulo')::date);
  v_fornecedor text := nullif(btrim(coalesce(p_compra->>'fornecedor', '')), '');
  v_pagamento  text := p_compra->>'pagamento';
  v_venc       date := (p_compra->>'vencimento')::date;
  v_parcelas   integer := coalesce((p_compra->>'parcelas')::integer, 1);
  v_itens      jsonb := '[]'::jsonb;
  v_item       jsonb;
  v_prod       uuid;
  v_nome       text;
  v_ativo      boolean;
  v_saldo      numeric;
  v_custo      numeric;
  v_qtd        numeric;
  v_valor      numeric;
  v_total      numeric := 0;
  v_base       numeric;
  v_nomes      text[] := '{}';
  v_descricao  text;
  v_ids        jsonb := '[]'::jsonb;
  r            record;
begin
  if v_id is null or v_empresa is null then
    raise exception 'Compra inválida.';
  end if;
  if not tem_permissao(v_empresa, 'estoque.acessar') then
    raise exception 'Você não tem permissão para movimentar o estoque.' using errcode = '42501';
  end if;
  if v_pagamento is null or v_pagamento not in ('pago', 'depois', 'parcelado', 'registrada') then
    raise exception 'Informe como a compra foi paga.';
  end if;
  if v_pagamento <> 'registrada' and not tem_permissao(v_empresa, 'despesas.gerenciar') then
    raise exception 'Você não tem permissão para lançar a despesa da compra.' using errcode = '42501';
  end if;

  -- O mesmo envio de novo (toque duplo, queda de rede): devolve o que já foi gravado.
  perform pg_advisory_xact_lock(hashtextextended('compra_estoque:' || v_id::text, 0));
  select c.valor_total into v_total from public.estoque_compras c where c.id = v_id and c.empresa_id = v_empresa;
  if found then
    return jsonb_build_object('repetida', true, 'valor_total', v_total, 'produtos', '[]'::jsonb);
  end if;
  v_total := 0;

  if v_data > v_hoje then
    raise exception 'A data da compra não pode ser no futuro.';
  end if;
  if v_pagamento in ('depois', 'parcelado') and v_venc is null then
    raise exception 'Informe o vencimento.';
  end if;
  if v_pagamento in ('depois', 'parcelado') and v_venc < v_data then
    raise exception 'O vencimento não pode ser antes da compra.';
  end if;
  if v_pagamento = 'parcelado' and v_parcelas not between 2 and 24 then
    raise exception 'O parcelamento vai de 2 a 24 vezes.';
  end if;
  if jsonb_typeof(p_compra->'itens') is distinct from 'array'
     or jsonb_array_length(p_compra->'itens') not between 1 and 100 then
    raise exception 'Coloque de 1 a 100 produtos na compra.';
  end if;

  -- Confere todos os itens e cadastra os produtos novos (saldo 0; a entrada abaixo soma).
  for v_item in select e.value from jsonb_array_elements(p_compra->'itens') as e(value) loop
    v_qtd   := round((v_item->>'quantidade')::numeric, 3);
    v_valor := round((v_item->>'valor')::numeric, 2);
    if v_qtd is null or v_qtd <= 0 or v_qtd > 9999999.999 then
      raise exception 'Informe uma quantidade maior que zero em todos os produtos.';
    end if;
    if v_valor is null or v_valor < 0 or v_valor > 99999999.99 then
      raise exception 'Informe o valor pago em todos os produtos.';
    end if;
    v_prod := (v_item->>'produto_id')::uuid;
    if v_prod is null then
      v_nome := nullif(btrim(coalesce(v_item->>'nome', '')), '');
      if v_nome is null then
        raise exception 'Informe o nome do produto novo.';
      end if;
      v_prod := gen_random_uuid();
      insert into public.produtos (id, empresa_id, nome, categoria, unidade, tipo, estoque_atual, estoque_minimo, preco_custo)
      values (v_prod, v_empresa, v_nome, coalesce(nullif(v_item->>'categoria', ''), 'outros'),
              coalesce(nullif(v_item->>'unidade', ''), 'un'), coalesce(nullif(v_item->>'tipo', ''), 'material'), 0, 0, 0);
    end if;
    if v_itens @> jsonb_build_array(jsonb_build_object('p', v_prod)) then
      raise exception 'Há um produto repetido na compra.';
    end if;
    v_itens := v_itens || jsonb_build_object('p', v_prod, 'q', v_qtd, 'v', v_valor);
    v_total := v_total + v_valor;
  end loop;
  if v_total > 99999999.99 then
    raise exception 'Valor da compra grande demais.';
  end if;

  insert into public.estoque_compras (id, empresa_id, data_compra, fornecedor, valor_total, pagamento)
  values (v_id, v_empresa, v_data, v_fornecedor, v_total, v_pagamento);

  -- Travas sempre em ordem de id (como na 087 e na comanda): duas gravações não se esperam em círculo.
  for r in
    select (e.value->>'p')::uuid as produto, (e.value->>'q')::numeric as qtd, (e.value->>'v')::numeric as valor
      from jsonb_array_elements(v_itens) as e(value) order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('venda_estoque:' || r.produto::text, 0));
    select pr.nome, pr.ativo, coalesce(pr.estoque_atual, 0), coalesce(pr.preco_custo, 0)
      into v_nome, v_ativo, v_saldo, v_custo
      from public.produtos pr where pr.id = r.produto and pr.empresa_id = v_empresa;
    if not found then
      raise exception 'Produto não encontrado.';
    end if;
    if coalesce(v_ativo, true) = false then
      raise exception 'Produto inativo: %.', v_nome;
    end if;

    -- Custo médio. Sem saldo ou sem custo cadastrado não há o que ponderar: vale o desta compra.
    if v_saldo > 0 and v_custo > 0 then
      v_custo := (v_saldo * v_custo + r.valor) / (v_saldo + r.qtd);
    else
      v_custo := r.valor / r.qtd;
    end if;
    if v_custo > 99999999.99 then
      raise exception 'Custo unitário grande demais: %.', v_nome;
    end if;

    insert into public.estoque_movimentos (empresa_id, produto_id, tipo, quantidade, motivo, valor_custo, compra_id)
    values (v_empresa, r.produto, 'entrada', r.qtd,
            'Compra' || coalesce(' — ' || v_fornecedor, ''), r.valor, v_id);
    update public.produtos set preco_custo = round(v_custo, 2) where id = r.produto;

    v_nomes := v_nomes || v_nome;
    v_ids := v_ids || to_jsonb(r.produto);
  end loop;

  if v_pagamento <> 'registrada' and v_total > 0 then
    v_descricao := 'Compra de estoque'
      || coalesce(' — ' || v_fornecedor, '') || ': ' || array_to_string(v_nomes[1:3], ', ')
      || case when cardinality(v_nomes) > 3 then ' e mais ' || (cardinality(v_nomes) - 3) else '' end;
    if v_pagamento = 'parcelado' then
      -- Centavos que sobram ficam na última. Todas nascem já lançadas (recorrente = false: o
      -- lançamento automático do Financeiro não cria outras). Dia 31 cai no último dia do mês.
      v_base := trunc(v_total / v_parcelas, 2);
      if v_base <= 0 then
        raise exception 'Valor pequeno demais para parcelar.';
      end if;
      insert into public.despesas (empresa_id, descricao, categoria, valor, recorrente, data_vencimento, status,
                                   parcela_atual, total_parcelas, valor_total_compra, compra_estoque_id)
      select v_empresa, v_descricao, 'Produtos / Insumos',
             case when n = v_parcelas then v_total - v_base * (v_parcelas - 1) else v_base end,
             false, (v_venc + make_interval(months => n - 1))::date, 'pendente', n, v_parcelas, v_total, v_id
        from generate_series(1, v_parcelas) as n;
    else
      insert into public.despesas (empresa_id, descricao, categoria, valor, recorrente, data_vencimento,
                                   data_pagamento, status, compra_estoque_id)
      values (v_empresa, v_descricao, 'Produtos / Insumos', v_total, false,
              case when v_pagamento = 'pago' then v_data else v_venc end,
              case when v_pagamento = 'pago' then v_data end,
              (case when v_pagamento = 'pago' then 'pago' else 'pendente' end)::despesa_status, v_id);
    end if;
  end if;

  return jsonb_build_object('repetida', false, 'valor_total', v_total, 'produtos', v_ids);
end;
$$;

revoke all on function public.registrar_compra_estoque(jsonb) from public, anon;
grant execute on function public.registrar_compra_estoque(jsonb) to authenticated;

notify pgrst, 'reload schema';
