-- 109_saldo_troco_repasse_taxa.sql
-- Complementa o saldo da cliente (108): (1) troco da comanda guardado como crédito da cliente,
-- (2) tipos de item que o saldo pode pagar e (3) repasse da taxa da maquininha à cliente.
-- O uso do saldo continua no trigger da 108 (fn_saldo_uso_pagamento); aqui só as regras novas.
-- Reescreve fechar_comanda (096) e editar_comanda_v2 (105) com o método 'saldo' (108) e os trechos 109.

-- (1) Configuração da empresa
alter table public.empresas
  add column if not exists saldo_paga_servicos    boolean not null default true,
  add column if not exists saldo_paga_extras      boolean not null default true,
  add column if not exists saldo_paga_produtos    boolean not null default true,
  add column if not exists saldo_paga_pacotes     boolean not null default true,
  add column if not exists saldo_aceita_troco     boolean not null default true,
  add column if not exists taxa_repasse_permitido boolean not null default true,
  add column if not exists taxa_repasse_padrao    boolean not null default false;

-- Guarda de `empresas` (083/108): quem não é a dona muda só taxa_* e saldo_* (permissão config.taxas).
create or replace function public.fn_empresas_nao_dona_so_taxas()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_taxas text[];
begin
  -- Sem sessão (service role, cron, SQL Editor) e a dona: livres.
  if auth.uid() is null or public.eh_dona_da_empresa(old.id) then
    return new;
  end if;
  select coalesce(array_agg(k), '{}'::text[]) into v_taxas
    from jsonb_object_keys(to_jsonb(new)) as k
    where k like 'taxa\_%' or k like 'saldo\_%';
  if (to_jsonb(new) - v_taxas) is distinct from (to_jsonb(old) - v_taxas) then
    raise exception 'Só a dona altera os dados da empresa; as taxas dependem da permissão "Editar taxas"'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- (2) Acréscimo repassado à cliente (fora do faturamento e da comissão; só muda o líquido do cartão)
alter table public.pagamentos add column if not exists acrescimo_taxa numeric(10,2);
do $$ begin
  alter table public.pagamentos add constraint pagamentos_acrescimo_taxa_positivo
    check (acrescimo_taxa is null or acrescimo_taxa > 0);
exception when duplicate_object then null; end $$;

-- (3) Crédito nascido do troco de uma comanda (um por comanda)
alter table public.saldo_movimentos
  add column if not exists comanda_origem_id uuid references public.comandas(id) on delete set null;
create unique index if not exists saldo_mov_troco_comanda_uq
  on public.saldo_movimentos (comanda_origem_id) where tipo = 'credito' and comanda_origem_id is not null;

/**
 * Acréscimo para o salão receber `v` cheio numa taxa `t`: o cartão passa ceil(v / (1 − t)) no
 * centavo. Sem taxa (null/0) ou taxa inválida: 0. Mesma conta de `acrescimoRepasse` (shared).
 */
create or replace function public.acrescimo_repasse(p_valor numeric, p_taxa numeric)
returns numeric language sql immutable as $$
  select case
    when p_valor is null or p_valor <= 0 or p_taxa is null or p_taxa <= 0 or p_taxa >= 1 then 0
    else ceil(round(p_valor, 2) * 100 / (1 - p_taxa) - 0.000000001) / 100 - round(p_valor, 2)
  end;
$$;
grant execute on function public.acrescimo_repasse(numeric, numeric) to authenticated;

/** 'R$ 1234,56' para mensagens de erro. */
create or replace function public.texto_reais(p numeric)
returns text language sql immutable as $$
  select 'R$ ' || replace(to_char(coalesce(p, 0), 'FM999999990.00'), '.', ',');
$$;

/** Validade de um crédito novo pela configuração da empresa (null = não expira). */
create or replace function public.saldo_expira_padrao(p_empresa uuid, p_pago_em timestamptz)
returns timestamptz language sql stable security definer set search_path = public as $$
  select case when e.saldo_expira_ativo and coalesce(e.saldo_validade_dias, 0) > 0
              then p_pago_em + make_interval(days => e.saldo_validade_dias) end
    from public.empresas e where e.id = p_empresa;
$$;

/**
 * Crédito do troco de uma comanda fechada. O troco sai da própria comanda (pagamentos − total
 * cobrado), nunca de um valor informado: chamar direto não cria saldo do nada. `p_guardar` false
 * (ou sem troco) tira o crédito. O que outra comanda já usou dele não some: o crédito não desce
 * abaixo do usado. Chamada por fechar_comanda e editar_comanda_v2 (security invoker: a RLS de
 * saldo_movimentos não deixa o usuário alterar nem apagar o crédito).
 */
create or replace function public.saldo_guardar_troco(p_comanda uuid, p_guardar boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_c      record;
  v_troco  numeric;
  v_tc     record;
begin
  select c.id, c.empresa_id, c.clientes_id, coalesce(c.fechada_at, now()) as fechada_at,
         c.valor_total - coalesce(c.desconto, 0) as total
    into v_c
    from comandas c where c.id = p_comanda;
  if v_c.id is null or v_c.empresa_id not in (select minha_empresas()) then
    raise exception 'Comanda não encontrada.' using errcode = '42501';
  end if;
  if not (public.tem_permissao(v_c.empresa_id, 'comanda.fechar')
          or public.tem_permissao(v_c.empresa_id, 'comanda.editar_fechada')) then
    raise exception 'Você não tem permissão para guardar o troco como saldo.' using errcode = '42501';
  end if;

  select round(greatest(coalesce(sum(p.valor), 0) - v_c.total, 0), 2) into v_troco
    from pagamentos p where p.comanda_id = p_comanda;
  if v_troco < 0.01 then p_guardar := false; end if;

  if p_guardar then
    if v_c.clientes_id is null then
      raise exception 'Para guardar o troco como saldo, escolha uma cliente cadastrada.';
    end if;
    if not coalesce((select e.saldo_aceita_troco from empresas e where e.id = v_c.empresa_id), false) then
      raise exception 'Guardar o troco como saldo está desligado nas Configurações.';
    end if;
  end if;

  select c.id, c.valor,
         coalesce((select sum(m.valor) from saldo_movimentos m where m.credito_id = c.id), 0) as usado
    into v_tc
    from saldo_movimentos c
   where c.comanda_origem_id = p_comanda and c.tipo = 'credito'
   for update;

  if v_tc.id is not null then
    if (case when p_guardar then v_troco else 0 end) < v_tc.usado - 0.005 then
      raise exception 'O troco guardado desta comanda já foi usado (%). O crédito não pode ficar menor que isso.',
        public.texto_reais(v_tc.usado);
    end if;
    if p_guardar then
      update saldo_movimentos set valor = v_troco where id = v_tc.id;
    else
      delete from saldo_movimentos where id = v_tc.id;
    end if;
  elsif p_guardar then
    insert into saldo_movimentos
      (empresa_id, cliente_id, tipo, valor, pago_em, expira_em, comanda_origem_id, observacao, created_by)
    values (v_c.empresa_id, v_c.clientes_id, 'credito', v_troco, v_c.fechada_at,
            public.saldo_expira_padrao(v_c.empresa_id, v_c.fechada_at), p_comanda, 'Troco da comanda', auth.uid());
  end if;
end;
$$;
revoke all on function public.saldo_guardar_troco(uuid, boolean) from public, anon;
grant execute on function public.saldo_guardar_troco(uuid, boolean) to authenticated;

create or replace function public.fechar_comanda(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_empresa      uuid;
  v_comanda      uuid;
  v_cliente      uuid;
  v_existente    uuid;
  v_ats          jsonb;
  v_itens        jsonb;
  v_pags         jsonb;
  v_ag           uuid;
  v_ln           uuid;
  v_pc           uuid;
  v_tipo         text;
  v_txt          text;
  v_val          numeric;
  v_qtd          numeric;
  v_tot          numeric;
  v_taxa         numeric;
  v_parc         int;
  v_n            int;
  v_m            int;
  v_np           int := 0;
  v_rows         int;
  v_subtotal     numeric := 0;
  v_desconto     numeric;
  v_reserva      numeric;
  v_reserva_aplic numeric;
  v_total        numeric;
  v_pago         numeric := 0;
  v_cortesia     numeric := 0;
  v_qtd_pag      int := 0;
  v_tem_pacote   boolean := false;
  v_tem_pacote_novo boolean := false;  -- 096: pacote vendido agora (sem pacote_cliente_id)
  v_pc_emp       uuid;
  v_pc_cli       uuid;
  v_pc_pac       uuid;
  v_pc_cob       text;
  v_pc_st        text;
  v_pc_valor     numeric;
  v_venda_pac    uuid;
  v_tem_produto  boolean := false;
  v_tot_pacotes  numeric := 0;
  v_desc_pacotes numeric := 0;
  v_tot_produtos numeric := 0;
  v_desc_produtos numeric := 0;
  v_hoje         date;
  v_venda        uuid;
  v_cotas        bigint[];
  v_st           text;
  v_erro         text;
  -- 109: saldo (tipos liberados), troco como crédito e repasse da taxa
  v_saldo_uso    numeric := 0;
  v_elegivel     numeric := 0;
  v_troco        numeric;
  v_troco_saldo  boolean := false;
  v_repasse      boolean := false;
  v_cfg          record;
  -- atendimentos
  a_id      uuid[]    := '{}';
  a_valor   numeric[] := '{}';
  a_linhas  boolean[] := '{}';
  a_tem_pac boolean[] := '{}';
  a_pacote  uuid[]    := '{}';
  a_cota    bigint[]  := '{}';
  -- linhas de agendamento_servicos (multi-serviço)
  l_id    uuid[]    := '{}';
  l_at    int[]     := '{}';
  l_valor numeric[] := '{}';
  l_cota  bigint[]  := '{}';
  -- itens extras
  i_id      uuid[]    := '{}';
  i_tipo    text[]    := '{}';
  i_desc    text[]    := '{}';
  i_servico uuid[]    := '{}';
  i_produto uuid[]    := '{}';
  i_pacote  uuid[]    := '{}';
  i_pc      uuid[]    := '{}';  -- 096: pacote_clientes "a cobrar" do item (null = pacote novo)
  i_prof    uuid[]    := '{}';
  i_qtd     numeric[] := '{}';
  i_valor   numeric[] := '{}';
  i_cota    bigint[]  := '{}';
  -- partes do rateio
  r_peso bigint[] := '{}';
  r_tipo text[]   := '{}';
  r_idx  int[]    := '{}';
  r      record;
  r2     record;
  k      int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Dados da comanda inválidos.';
  end if;
  v_empresa := nullif(p->>'empresa_id', '')::uuid;
  v_comanda := nullif(p->>'comanda_id', '')::uuid;
  if v_empresa is null or v_comanda is null then
    raise exception 'Dados da comanda inválidos.';
  end if;

  if not tem_permissao(v_empresa, 'comanda.fechar') then
    raise exception 'Você não tem permissão para fechar a comanda.' using errcode = '42501';
  end if;

  -- Idempotência: nova tentativa da mesma comanda (queda de rede depois do commit).
  select empresa_id into v_existente from public.comandas where id = v_comanda;
  if found then
    if v_existente = v_empresa then
      return v_comanda;
    end if;
    raise exception 'Esta comanda pertence a outra empresa.';
  end if;

  v_cliente := nullif(p->>'cliente_id', '')::uuid;
  v_ats   := coalesce(p->'atendimentos', '[]'::jsonb);
  v_itens := coalesce(p->'itens', '[]'::jsonb);
  v_pags  := coalesce(p->'pagamentos', '[]'::jsonb);
  if jsonb_typeof(v_ats) <> 'array' or jsonb_typeof(v_itens) <> 'array' or jsonb_typeof(v_pags) <> 'array' then
    raise exception 'Dados da comanda inválidos.';
  end if;
  if jsonb_array_length(v_ats) = 0 and jsonb_array_length(v_itens) = 0 then
    raise exception 'Comanda vazia.';
  end if;

  -- Atendimentos ------------------------------------------------
  for r in select e.value as j from jsonb_array_elements(v_ats) e loop
    if jsonb_typeof(r.j) <> 'object' then
      raise exception 'Atendimento inválido.';
    end if;
    v_ag := nullif(r.j->>'agendamento_id', '')::uuid;
    if v_ag is null then
      raise exception 'Atendimento inválido.';
    end if;
    if v_ag = any(a_id) then
      raise exception 'Atendimento repetido na comanda.';
    end if;
    v_n := coalesce(array_length(a_id, 1), 0) + 1;
    a_id[v_n] := v_ag;
    a_cota[v_n] := 0;

    if jsonb_typeof(r.j->'linhas') = 'array' and jsonb_array_length(r.j->'linhas') > 0 then
      v_tot := 0;
      for r2 in select e.value as j from jsonb_array_elements(r.j->'linhas') e loop
        v_ln := nullif(r2.j->>'ag_servico_id', '')::uuid;
        v_val := round((r2.j->>'valor')::numeric, 2);
        if v_ln is null or v_val is null or v_val < 0 then
          raise exception 'Serviço do atendimento inválido.';
        end if;
        if v_ln = any(l_id) then
          raise exception 'Serviço do atendimento repetido na comanda.';
        end if;
        v_m := coalesce(array_length(l_id, 1), 0) + 1;
        l_id[v_m] := v_ln;
        l_at[v_m] := v_n;
        l_valor[v_m] := v_val;
        l_cota[v_m] := 0;
        v_tot := v_tot + v_val;
      end loop;
      a_linhas[v_n] := true;
      a_valor[v_n] := v_tot;
    else
      v_val := round((r.j->>'valor')::numeric, 2);
      if v_val is null or v_val < 0 then
        raise exception 'Valor do atendimento inválido.';
      end if;
      a_linhas[v_n] := false;
      a_valor[v_n] := v_val;
    end if;

    -- Vínculo de pacote: chave presente = gravar (uuid ou null = desvincular); ausente = mantém.
    if r.j ? 'pacote_cliente_id' then
      a_tem_pac[v_n] := true;
      a_pacote[v_n] := nullif(r.j->>'pacote_cliente_id', '')::uuid;
      if a_pacote[v_n] is not null and not exists (
        select 1 from public.pacote_clientes pc where pc.id = a_pacote[v_n] and pc.empresa_id = v_empresa
      ) then
        raise exception 'Pacote da cliente não encontrado.';
      end if;
    else
      a_tem_pac[v_n] := false;
      v_pc := null;
      select ag.pacote_cliente_id into v_pc
        from public.agendamentos ag where ag.id = v_ag and ag.empresa_id = v_empresa;
      a_pacote[v_n] := v_pc;
    end if;
    if a_pacote[v_n] is not null and a_valor[v_n] > 0 then
      raise exception 'Atendimento coberto por pacote deve ficar com valor R$ 0,00.';
    end if;
    v_st := null;
    select ag.status::text into v_st
      from public.agendamentos ag where ag.id = v_ag and ag.empresa_id = v_empresa;
    if v_st in ('cancelado', 'faltou') then
      raise exception 'Atendimento cancelado ou com falta não entra na comanda.';
    end if;

    v_subtotal := v_subtotal + a_valor[v_n];
  end loop;

  -- Itens extras ------------------------------------------------
  for r in select e.value as j from jsonb_array_elements(v_itens) e loop
    if jsonb_typeof(r.j) <> 'object' then
      raise exception 'Item da comanda inválido.';
    end if;
    v_tipo := r.j->>'tipo';
    v_qtd := round((r.j->>'quantidade')::numeric, 3);
    v_val := round((r.j->>'valor_unit')::numeric, 2);
    v_txt := btrim(coalesce(r.j->>'descricao', ''));
    if v_tipo is null or v_tipo not in ('servico', 'produto', 'pacote')
       or v_qtd is null or v_qtd <= 0 or v_val is null or v_val < 0 or v_txt = '' then
      raise exception 'Item da comanda inválido.';
    end if;
    v_m := coalesce(array_length(i_id, 1), 0) + 1;
    i_id[v_m] := gen_random_uuid();
    i_tipo[v_m] := v_tipo;
    i_desc[v_m] := v_txt;
    i_qtd[v_m] := v_qtd;
    i_valor[v_m] := v_val;
    i_cota[v_m] := 0;
    i_servico[v_m] := case when v_tipo = 'servico' then nullif(r.j->>'servico_id', '')::uuid end;
    i_produto[v_m] := case when v_tipo = 'produto' then nullif(r.j->>'produto_id', '')::uuid end;
    i_pacote[v_m]  := case when v_tipo = 'pacote'  then nullif(r.j->>'pacote_id', '')::uuid end;
    i_prof[v_m]    := case when v_tipo = 'servico' then nullif(r.j->>'profissional_id', '')::uuid end;
    i_pc[v_m]      := case when v_tipo = 'pacote'  then nullif(r.j->>'pacote_cliente_id', '')::uuid end;

    if v_tipo = 'produto' then
      if i_produto[v_m] is null then
        raise exception 'Item da comanda inválido.';
      end if;
      if not exists (select 1 from public.produtos pr where pr.id = i_produto[v_m] and pr.empresa_id = v_empresa) then
        raise exception 'Produto não encontrado: %.', v_txt;
      end if;
      v_tem_produto := true;
      v_tot_produtos := v_tot_produtos + round(v_val * v_qtd, 2);
    elsif v_tipo = 'pacote' and i_pc[v_m] is not null then
      -- 096: pacote "a cobrar" (vendido com "Cobrar na comanda"). Nada de pacote novo: o existente
      -- é cobrado nesta comanda. Trava a linha: duas comandas não cobram o mesmo pacote.
      if i_pc[v_m] = any(i_pc[1:v_m - 1]) then
        raise exception 'Pacote a cobrar repetido na comanda.';
      end if;
      if v_qtd <> 1 then
        raise exception 'Pacote a cobrar entra na comanda com quantidade 1.';
      end if;
      v_pc_emp := null;
      select pc.empresa_id, pc.cliente_id, pc.pacote_id, pc.cobranca, pc.status, pc.valor_pago
        into v_pc_emp, v_pc_cli, v_pc_pac, v_pc_cob, v_pc_st, v_pc_valor
        from public.pacote_clientes pc where pc.id = i_pc[v_m]
         for update;
      if v_pc_emp is null or v_pc_emp <> v_empresa then
        raise exception 'Pacote a cobrar não encontrado: %.', v_txt;
      end if;
      if v_cliente is null or v_pc_cli <> v_cliente then
        raise exception 'Este pacote a cobrar é de outra cliente: %.', v_txt;
      end if;
      if v_pc_cob <> 'pendente' then
        raise exception 'Este pacote já foi cobrado: %. Tire o item da comanda.', v_txt;
      end if;
      if v_pc_st = 'cancelado' then
        raise exception 'Este pacote foi cancelado: %. Tire o item da comanda.', v_txt;
      end if;
      -- O valor é o combinado na venda (por quem tinha pacotes.vender e, com desconto, comanda.desconto).
      -- Baixá-lo aqui seria desconto sem a permissão: desconto só pelo desconto da comanda (rateado).
      if v_val <> round(coalesce(v_pc_valor, 0), 2) then
        raise exception 'O valor do pacote a cobrar não pode ser alterado: %. Para dar desconto, use o desconto da comanda.', v_txt;
      end if;
      i_pacote[v_m] := v_pc_pac;
      v_tem_pacote := true;
      v_tot_pacotes := v_tot_pacotes + round(v_val * v_qtd, 2);
    elsif v_tipo = 'pacote' then
      if i_pacote[v_m] is null then
        raise exception 'Item da comanda inválido.';
      end if;
      if v_qtd <> trunc(v_qtd) then
        raise exception 'Quantidade de pacote deve ser um número inteiro.';
      end if;
      if not exists (select 1 from public.pacotes pk where pk.id = i_pacote[v_m] and pk.empresa_id = v_empresa) then
        raise exception 'Pacote não encontrado: %.', v_txt;
      end if;
      v_tem_pacote := true;
      v_tem_pacote_novo := true;
      v_tot_pacotes := v_tot_pacotes + round(v_val * v_qtd, 2);
    elsif i_servico[v_m] is not null
          and not exists (select 1 from public.servicos s where s.id = i_servico[v_m] and s.empresa_id = v_empresa) then
      raise exception 'Serviço não encontrado: %.', v_txt;
    end if;

    v_subtotal := v_subtotal + round(v_val * v_qtd, 2);
  end loop;

  -- 093: cliente, maquininhas gravadas e profissionais dos extras da MESMA empresa.
  v_erro := public.conferir_vinculos_empresa(
    v_empresa,
    v_cliente,
    array(select nullif(x.j->>'maquininha_id', '')::uuid
            from jsonb_array_elements(v_pags) as x(j)
           where jsonb_typeof(x.j) = 'object' and x.j->>'metodo' in ('credito', 'debito')),
    i_prof
  );
  if v_erro is not null then
    raise exception '%', v_erro;
  end if;

  if v_tem_pacote then
    -- 096: cobrar um pacote "a cobrar" não é vender: só o pacote novo exige pacotes.vender.
    if v_tem_pacote_novo and not tem_permissao(v_empresa, 'pacotes.vender') then
      raise exception 'Você não tem permissão para vender pacotes.' using errcode = '42501';
    end if;
    if v_cliente is null then
      raise exception 'Para vender pacote, escolha uma cliente cadastrada.';
    end if;
  end if;

  -- Totais (recalculados aqui; nada vem da tela) ----------------
  v_desconto := round(coalesce((p->>'desconto')::numeric, 0), 2);
  if v_desconto < 0 then
    raise exception 'Desconto inválido.';
  end if;
  if v_desconto > v_subtotal then
    raise exception 'O desconto não pode ser maior que o subtotal.';
  end if;

  select coalesce(sum(t.valor), 0) into v_reserva
    from public.taxas_reserva t
   where t.empresa_id = v_empresa and t.agendamento_id = any(a_id) and t.status = 'pago';
  v_reserva_aplic := least(v_reserva, greatest(v_subtotal - v_desconto, 0));
  v_total := greatest(v_subtotal - v_desconto - v_reserva_aplic, 0);

  -- Pagamentos ---------------------------------------------------
  for r in select e.value as j from jsonb_array_elements(v_pags) e loop
    if jsonb_typeof(r.j) <> 'object' then
      raise exception 'Pagamento inválido.';
    end if;
    v_val := round((r.j->>'valor')::numeric, 2);
    v_txt := r.j->>'metodo';
    v_parc := coalesce((r.j->>'parcelas')::int, 1);
    v_taxa := (r.j->>'taxa_perc')::numeric;
    if v_val is null or v_val < 0 or v_txt is null
       or v_txt not in ('dinheiro', 'pix', 'credito', 'debito', 'cortesia', 'saldo') or v_parc < 1 then
      raise exception 'Pagamento inválido.';
    end if;
    if v_taxa is not null and (v_taxa < 0 or v_taxa >= 1) then
      raise exception 'Taxa do cartão inválida.';
    end if;
    -- 109: repasse da taxa (só cartão com taxa cadastrada); soma o que vai com saldo.
    if coalesce((r.j->>'repassar_taxa')::boolean, false) and v_val > 0 then
      if v_txt not in ('credito', 'debito') or v_taxa is null or v_taxa <= 0 then
        raise exception 'O repasse da taxa só vale para cartão com taxa cadastrada.';
      end if;
      v_repasse := true;
    end if;
    if v_txt = 'saldo' and v_val > 0 then
      v_saldo_uso := v_saldo_uso + v_val;
    end if;
    if v_val > 0 then
      v_qtd_pag := v_qtd_pag + 1;
      v_pago := v_pago + v_val;
      if v_txt = 'cortesia' then
        v_cortesia := v_cortesia + v_val;
      end if;
    end if;
  end loop;
  if v_total >= 0.01 and v_pago < v_total - 0.005 then
    raise exception 'O pagamento não cobre o total da comanda.';
  end if;

  -- Desconto e cortesia com valor (a cortesia automática de R$ 0 passa).
  if (v_desconto > 0 or v_cortesia > 0) and not tem_permissao(v_empresa, 'comanda.desconto') then
    raise exception 'Você não tem permissão para dar desconto ou cortesia.' using errcode = '42501';
  end if;

  -- Rateio do desconto manual -----------------------------------
  for k in 1..coalesce(array_length(a_id, 1), 0) loop
    if not a_linhas[k] then
      v_np := v_np + 1;
      r_peso[v_np] := (a_valor[k] * 100)::bigint;
      r_tipo[v_np] := 'a';
      r_idx[v_np] := k;
    end if;
  end loop;
  for k in 1..coalesce(array_length(l_id, 1), 0) loop
    v_np := v_np + 1;
    r_peso[v_np] := (l_valor[k] * 100)::bigint;
    r_tipo[v_np] := 'l';
    r_idx[v_np] := k;
  end loop;
  for k in 1..coalesce(array_length(i_id, 1), 0) loop
    v_np := v_np + 1;
    r_peso[v_np] := (round(i_valor[k] * i_qtd[k], 2) * 100)::bigint;
    r_tipo[v_np] := 'i';
    r_idx[v_np] := k;
  end loop;
  v_cotas := public.ratear_desconto_centavos((v_desconto * 100)::bigint, r_peso);
  for k in 1..v_np loop
    if r_tipo[k] = 'a' then
      a_cota[r_idx[k]] := v_cotas[k];
    elsif r_tipo[k] = 'l' then
      l_cota[r_idx[k]] := v_cotas[k];
      a_cota[l_at[r_idx[k]]] := a_cota[l_at[r_idx[k]]] + v_cotas[k];
    else
      i_cota[r_idx[k]] := v_cotas[k];
      if i_tipo[r_idx[k]] = 'produto' then
        v_desc_produtos := v_desc_produtos + v_cotas[k]::numeric / 100;
      elsif i_tipo[r_idx[k]] = 'pacote' then
        v_desc_pacotes := v_desc_pacotes + v_cotas[k]::numeric / 100;
      end if;
    end if;
  end loop;

  -- 109: tipos que o saldo paga, troco como crédito e repasse ---------
  v_troco := greatest(v_pago - v_total, 0);
  v_troco_saldo := coalesce((p->>'troco_para_saldo')::boolean, false) and v_troco >= 0.01;
  select e.saldo_paga_servicos, e.saldo_paga_extras, e.saldo_paga_produtos, e.saldo_paga_pacotes,
         e.saldo_aceita_troco, e.taxa_repasse_permitido
    into v_cfg
    from public.empresas e where e.id = v_empresa;
  if v_repasse and not coalesce(v_cfg.taxa_repasse_permitido, false) then
    raise exception 'O repasse da taxa da maquininha está desligado nas Configurações.';
  end if;
  if v_troco_saldo then
    if v_cliente is null then
      raise exception 'Para guardar o troco como saldo, escolha uma cliente cadastrada.';
    end if;
    if not coalesce(v_cfg.saldo_aceita_troco, false) then
      raise exception 'Guardar o troco como saldo está desligado nas Configurações.';
    end if;
  end if;
  if v_saldo_uso > 0 then
    if coalesce(v_cfg.saldo_paga_servicos, true) then
      for k in 1..coalesce(array_length(a_id, 1), 0) loop
        v_elegivel := v_elegivel + a_valor[k] - a_cota[k]::numeric / 100;
      end loop;
    end if;
    for k in 1..coalesce(array_length(i_id, 1), 0) loop
      if (i_tipo[k] = 'servico' and coalesce(v_cfg.saldo_paga_extras, true))
         or (i_tipo[k] = 'produto' and coalesce(v_cfg.saldo_paga_produtos, true))
         or (i_tipo[k] = 'pacote' and coalesce(v_cfg.saldo_paga_pacotes, true)) then
        v_elegivel := v_elegivel + round(i_valor[k] * i_qtd[k], 2) - i_cota[k]::numeric / 100;
      end if;
    end loop;
    v_elegivel := least(greatest(v_elegivel, 0), v_total);
    if v_saldo_uso > v_elegivel + 0.005 then
      raise exception 'O saldo só pode pagar até % nesta comanda (tipos de item liberados nas Configurações).',
        public.texto_reais(v_elegivel);
    end if;
    -- O saldo não vira troco: paga no máximo o que as outras formas não cobriram.
    if v_saldo_uso > greatest(v_total - (v_pago - v_saldo_uso), 0) + 0.005 then
      raise exception 'O valor pago com saldo passa do que falta pagar. Diminua o valor do saldo.';
    end if;
  end if;

  -- ── Gravação (ordem preserva os triggers) ──────────────────

  -- (1) Comanda. profissional_id = quem fecha (policy de SELECT e comanda_pertence_ao_profissional).
  begin
    insert into public.comandas
      (id, empresa_id, clientes_id, profissional_id, status, valor_total, desconto, desconto_reserva, fechada_at)
    values
      (v_comanda, v_empresa, v_cliente, auth.uid(), 'fechada', v_subtotal,
       v_desconto + v_reserva_aplic, v_reserva_aplic, now());
  exception when unique_violation then
    -- Duas tentativas iguais ao mesmo tempo: a segunda espera a primeira e cai aqui.
    select empresa_id into v_existente from public.comandas where id = v_comanda;
    if found and v_existente = v_empresa then
      return v_comanda;
    end if;
    raise exception 'Este código de comanda já foi usado. Recarregue a tela e tente de novo.';
  end;

  -- (2) Linhas de multi-serviço (nenhum trigger lê esta tabela). Em ordem de id: duas comandas com
  --     as mesmas linhas/atendimentos em ordens diferentes não travam uma à outra (deadlock).
  for k in select g.ix from generate_subscripts(l_id, 1) as g(ix) order by l_id[g.ix] loop
    update public.agendamento_servicos s
       set valor = l_valor[k],
           desconto_rateado = l_cota[k]::numeric / 100
     where s.id = l_id[k] and s.agendamento_id = a_id[l_at[k]] and s.empresa_id = v_empresa;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'Não foi possível salvar o valor dos serviços do atendimento.';
    end if;
  end loop;

  -- (3) Atendimentos: tudo no MESMO UPDATE da transição para 'concluido' (065, 078, 061), em ordem de id.
  for k in select g.ix from generate_subscripts(a_id, 1) as g(ix) order by a_id[g.ix] loop
    update public.agendamentos a
       set valor = a_valor[k],
           desconto_rateado = a_cota[k]::numeric / 100,
           pacote_cliente_id = case when a_tem_pac[k] then a_pacote[k] else a.pacote_cliente_id end,
           comanda_id = v_comanda,
           status = 'concluido'
     where a.id = a_id[k]
       and a.empresa_id = v_empresa
       and a.comanda_id is null
       and a.status not in ('cancelado', 'faltou');
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      if exists (select 1 from public.agendamentos x where x.id = a_id[k] and x.comanda_id is not null) then
        raise exception 'Este atendimento já teve a comanda fechada.';
      end if;
      if exists (select 1 from public.agendamentos x where x.id = a_id[k] and x.status in ('cancelado', 'faltou')) then
        raise exception 'Atendimento cancelado ou com falta não entra na comanda.';
      end if;
      raise exception 'Você não tem permissão para fechar a comanda deste atendimento.' using errcode = '42501';
    end if;
  end loop;

  -- (4) Itens extras (085 cria a comissão do serviço com profissional, datada por fechada_at).
  if coalesce(array_length(i_id, 1), 0) > 0 then
    insert into public.comanda_itens
      (id, comanda_id, empresa_id, tipo, descricao, servico_id, produto_id, pacote_id,
       profissional_id, quantidade, valor_unit, desconto_rateado)
    select i_id[g.ix], v_comanda, v_empresa, i_tipo[g.ix], i_desc[g.ix], i_servico[g.ix], i_produto[g.ix], i_pacote[g.ix],
           i_prof[g.ix], i_qtd[g.ix], i_valor[g.ix], i_cota[g.ix]::numeric / 100
      from generate_subscripts(i_id, 1) as g(ix)
     order by g.ix;
  end if;

  -- (5) Pacotes: venda com o desconto rateado deles (096: sempre que há item de pacote, mesmo R$ 0,
  --     para todo pacote cobrado ter venda_id); depois os pacotes, ligados a ela.
  --     Novo: um pacote_clientes por unidade. valor_pago = o que a cliente pagou de fato por unidade:
  --     (valor × qtd − cota do desconto) do item, dividido em centavos entre as unidades (o resto,
  --     1 centavo cada, vai nas primeiras) — a soma bate com vendas.valor_final dos pacotes
  --     (relatório de Pacotes = Financeiro).
  --     A cobrar (096): o pacote_clientes existente passa a 'paga', valor_pago = valor − cota.
  if v_tem_pacote then
    perform set_config('app.pacote_rpc', 'on', true);  -- libera a guarda de pacote_clientes (096)
    v_hoje := (now() at time zone 'America/Sao_Paulo')::date;
    v_venda_pac := gen_random_uuid();
    insert into public.vendas (id, empresa_id, cliente_id, valor_total, desconto, observacao)
    values (v_venda_pac, v_empresa, v_cliente, v_tot_pacotes, v_desc_pacotes, 'Pacote(s) via comanda');

    insert into public.pacote_clientes
      (empresa_id, pacote_id, cliente_id, data_inicio, data_validade, valor_pago, status, cobranca, venda_id, comanda_id)
    select v_empresa, i_pacote[g.ix], v_cliente, v_hoje,
           case when pk.validade_dias is not null then v_hoje + pk.validade_dias end,
           ((pl.liquido / pl.q) + case when u.n <= pl.liquido % pl.q then 1 else 0 end)::numeric / 100,
           'ativo', 'paga', v_venda_pac, v_comanda
      from generate_subscripts(i_id, 1) as g(ix)
      join public.pacotes pk on pk.id = i_pacote[g.ix]
      cross join lateral (
        select greatest(1, round(i_qtd[g.ix])::int) as q,
               (round(i_valor[g.ix] * i_qtd[g.ix], 2) * 100)::bigint - i_cota[g.ix] as liquido
      ) as pl
      cross join lateral generate_series(1, pl.q) as u(n)
     where i_tipo[g.ix] = 'pacote' and i_pc[g.ix] is null
     order by g.ix, u.n;

    for k in select g.ix from generate_subscripts(i_id, 1) as g(ix)
              where i_tipo[g.ix] = 'pacote' and i_pc[g.ix] is not null
              order by i_pc[g.ix]
    loop
      update public.pacote_clientes pc
         set cobranca = 'paga',
             valor_pago = ((round(i_valor[k] * i_qtd[k], 2) * 100)::bigint - i_cota[k])::numeric / 100,
             venda_id = v_venda_pac,
             comanda_id = v_comanda
       where pc.id = i_pc[k] and pc.empresa_id = v_empresa and pc.cobranca = 'pendente';
      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception 'Não foi possível cobrar o pacote: %.', i_desc[k];
      end if;
    end loop;
  end if;

  -- (6) Produtos: trava (mesma chave da 087/088, em ordem de id) → baixa → venda.
  if v_tem_produto then
    for r in
      select i_produto[g.ix] as produto_id
        from generate_subscripts(i_id, 1) as g(ix)
       where i_tipo[g.ix] = 'produto'
       group by i_produto[g.ix]
       order by i_produto[g.ix]
    loop
      perform pg_advisory_xact_lock(hashtextextended('venda_estoque:' || r.produto_id::text, 0));
    end loop;

    insert into public.estoque_movimentos (empresa_id, produto_id, tipo, quantidade, motivo, agendamento_id, comanda_id)
    select v_empresa, i_produto[g.ix], 'saida', i_qtd[g.ix], 'Produto via comanda — ' || i_desc[g.ix], a_id[1], v_comanda
      from generate_subscripts(i_id, 1) as g(ix)
     where i_tipo[g.ix] = 'produto'
     order by i_produto[g.ix], g.ix;

    v_venda := gen_random_uuid();
    insert into public.vendas (id, empresa_id, cliente_id, valor_total, desconto, observacao)
    values (v_venda, v_empresa, v_cliente, v_tot_produtos, v_desc_produtos, 'Via comanda');
    insert into public.venda_itens (empresa_id, venda_id, produto_id, quantidade, preco_unitario)
    select v_empresa, v_venda, i_produto[g.ix], i_qtd[g.ix], i_valor[g.ix]
      from generate_subscripts(i_id, 1) as g(ix)
     where i_tipo[g.ix] = 'produto'
     order by i_produto[g.ix], g.ix;
  end if;

  -- (7) Pagamentos. Total R$ 0 sem pagamento com valor = uma Cortesia R$ 0.
  if v_qtd_pag = 0 then
    insert into public.pagamentos
      (empresa_id, comanda_id, valor, metodo, bandeira, parcelas, taxa_perc, valor_liquido, maquininha_id, status)
    values (v_empresa, v_comanda, 0, 'cortesia', null, 1, null, null, null, 'pago');
  else
    insert into public.pagamentos
      (empresa_id, comanda_id, valor, metodo, bandeira, parcelas, taxa_perc, valor_liquido, maquininha_id, status, acrescimo_taxa)
    select v_empresa, v_comanda, n.valor, n.metodo::pagamento_metodo, n.bandeira, n.parcelas, n.taxa_perc,
           -- 109: com repasse, o líquido sai do que o cartão passou (valor + acréscimo)
           case when n.taxa_perc is not null
                then round((n.valor + public.acrescimo_repasse(n.valor, case when n.repassar then n.taxa_perc end))
                           * (1 - n.taxa_perc), 2) end,
           n.maquininha_id, 'pago',
           nullif(public.acrescimo_repasse(n.valor, case when n.repassar then n.taxa_perc end), 0)
      from (
        select round((x.j->>'valor')::numeric, 2) as valor,
               x.j->>'metodo' as metodo,
               case when x.j->>'metodo' in ('credito', 'debito') then nullif(btrim(x.j->>'bandeira'), '') end as bandeira,
               case when x.j->>'metodo' = 'credito' then coalesce((x.j->>'parcelas')::int, 1) else 1 end as parcelas,
               case when x.j->>'metodo' in ('credito', 'debito') then (x.j->>'taxa_perc')::numeric end as taxa_perc,  -- 093: 0% grava 0
               case when x.j->>'metodo' in ('credito', 'debito') then nullif(x.j->>'maquininha_id', '')::uuid end as maquininha_id,
               coalesce((x.j->>'repassar_taxa')::boolean, false) as repassar,  -- 109
               x.ord
          from jsonb_array_elements(v_pags) with ordinality as x(j, ord)
         where round((x.j->>'valor')::numeric, 2) > 0
      ) as n
     order by n.ord;
  end if;

  -- 109: troco guardado vira crédito da cliente (função security definer, conta pela própria comanda).
  if v_troco_saldo then
    perform public.saldo_guardar_troco(v_comanda, true);
  end if;

  return v_comanda;
end;
$$;


revoke all on function public.fechar_comanda(jsonb) from public, anon;
grant execute on function public.fechar_comanda(jsonb) to authenticated;

create or replace function public.editar_comanda_v2(p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_empresa       uuid;
  v_comanda       uuid;
  v_emp_cmd       uuid;
  v_status        text;
  v_fechada_at    timestamptz;
  v_desc_cmd      numeric;
  v_resv_cmd      numeric;
  v_desc_antigo   numeric;
  v_ag_comanda    uuid[];
  v_ats           jsonb;
  v_itens         jsonb;
  v_pags          jsonb;
  v_pag_orig      jsonb;
  v_qtd_orig      int;
  v_cortesia_orig numeric;
  v_ag            uuid;
  v_ln            uuid;
  v_pc            uuid;
  v_id            uuid;
  v_pid           uuid;
  v_pids          uuid[] := '{}';
  v_tipo          text;
  v_txt           text;
  v_val           numeric;
  v_qtd           numeric;
  v_tot           numeric;
  v_taxa          numeric;
  v_parc          int;
  v_n             int;
  v_m             int;
  v_np            int := 0;
  v_rows          int;
  v_subtotal      numeric := 0;
  v_congelado     numeric := 0;
  v_peso_congelado numeric := 0;
  v_desconto      numeric;
  v_reserva       numeric;
  v_reserva_aplic numeric;
  v_total         numeric;
  v_pago          numeric := 0;
  v_cortesia      numeric := 0;
  v_qtd_pag       int := 0;
  v_cotas         bigint[];
  e_tipo          text;
  e_valor         numeric;
  e_qtd           numeric;
  e_prof          uuid;
  e_desc          numeric;
  v_mudou         boolean := false;
  v_db_valor      numeric;
  v_db_desc       numeric;
  v_qtd_vis       int;
  v_erro          text;
  -- 109: saldo (tipos liberados), troco como crédito e repasse da taxa
  v_saldo_uso    numeric := 0;
  v_elegivel     numeric := 0;
  v_troco        numeric;
  v_troco_saldo  boolean := false;
  v_repasse      boolean := false;
  v_cfg          record;
  v_cliente_saldo uuid;
  ad_desc  numeric[] := '{}';
  ld_desc  numeric[] := '{}';
  a_id     uuid[]    := '{}';
  a_valor  numeric[] := '{}';
  a_linhas boolean[] := '{}';
  a_cota   bigint[]  := '{}';
  l_id    uuid[]    := '{}';
  l_at    int[]     := '{}';
  l_valor numeric[] := '{}';
  l_cota  bigint[]  := '{}';
  i_id      uuid[]    := '{}';
  i_existe  boolean[] := '{}';
  i_tipo    text[]    := '{}';
  i_desc    text[]    := '{}';
  i_servico uuid[]    := '{}';
  i_prof    uuid[]    := '{}';
  i_qtd     numeric[] := '{}';
  i_valor   numeric[] := '{}';
  i_cota    bigint[]  := '{}';
  ie_valor  numeric[] := '{}';
  ie_qtd    numeric[] := '{}';
  ie_prof   uuid[]    := '{}';
  ie_desc   numeric[] := '{}';
  r_peso bigint[] := '{}';
  r_tipo text[]   := '{}';
  r_idx  int[]    := '{}';
  r      record;
  -- 105: vínculo de pacote por atendimento (antigo gravado, novo pedido, mudou?)
  a_pac_antigo uuid[]    := '{}';
  a_pac_novo   uuid[]    := '{}';
  a_tem_pac    boolean[] := '{}';
  v_cli_ag     uuid;
  v_cli_pc     uuid;
  v_cob_pc     text;
  r2     record;
  k      int;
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

  select c.empresa_id, c.status::text, c.fechada_at, c.desconto, c.desconto_reserva
    into v_emp_cmd, v_status, v_fechada_at, v_desc_cmd, v_resv_cmd
    from public.comandas c where c.id = v_comanda;
  if not found then
    raise exception 'Comanda não encontrada.';
  end if;
  if v_emp_cmd <> v_empresa then
    raise exception 'Esta comanda pertence a outra empresa.';
  end if;
  if v_status <> 'fechada' then
    raise exception 'A comanda não está fechada.';
  end if;
  v_fechada_at := coalesce(v_fechada_at, now());
  v_desc_antigo := greatest(coalesce(v_desc_cmd, 0) - coalesce(v_resv_cmd, 0), 0);

  v_ats   := coalesce(p->'atendimentos', '[]'::jsonb);
  v_itens := coalesce(p->'itens', '[]'::jsonb);
  v_pags  := coalesce(p->'pagamentos', '[]'::jsonb);
  if jsonb_typeof(v_ats) <> 'array' or jsonb_typeof(v_itens) <> 'array' or jsonb_typeof(v_pags) <> 'array' then
    raise exception 'Dados da comanda inválidos.';
  end if;

  select coalesce(array_agg(a.id), '{}') into v_ag_comanda
    from public.agendamentos a where a.comanda_id = v_comanda and a.empresa_id = v_empresa;

  -- Quem edita precisa enxergar a comanda INTEIRA (atendimentos, itens e pagamentos): com parte
  -- invisível pela RLS, subtotal, rateio e pagamentos sairiam errados sem aviso. Os helpers definer
  -- devolvem só a quantidade real.
  if public.comanda_qtd_atendimentos(v_comanda) <> coalesce(array_length(v_ag_comanda, 1), 0) then
    raise exception 'Esta comanda tem atendimento de outra profissional que você não pode ver. Peça à dona ou à gestora para editar.'
      using errcode = '42501';
  end if;
  select count(*) into v_qtd_vis
    from public.comanda_itens ci where ci.comanda_id = v_comanda and ci.empresa_id = v_empresa;
  if public.comanda_qtd_itens(v_comanda) <> v_qtd_vis then
    raise exception 'Esta comanda tem item que você não pode ver. Peça à dona ou à gestora para editar.'
      using errcode = '42501';
  end if;
  select count(*) into v_qtd_vis
    from public.pagamentos pg where pg.comanda_id = v_comanda and pg.empresa_id = v_empresa;
  if public.comanda_qtd_pagamentos(v_comanda) <> v_qtd_vis then
    raise exception 'Esta comanda tem pagamento que você não pode ver. Peça à dona ou à gestora para editar.'
      using errcode = '42501';
  end if;

  -- Atendimentos: os mesmos da comanda (tirar atendimento é proibido). 105: o vínculo de pacote pode mudar.
  for r in select e.value as j from jsonb_array_elements(v_ats) e loop
    if jsonb_typeof(r.j) <> 'object' then
      raise exception 'Atendimento inválido.';
    end if;
    v_ag := nullif(r.j->>'agendamento_id', '')::uuid;
    if v_ag is null then
      raise exception 'Atendimento inválido.';
    end if;
    if v_ag = any(a_id) then
      raise exception 'Atendimento repetido na comanda.';
    end if;
    if not (v_ag = any(v_ag_comanda)) then
      raise exception 'Atendimento não pertence a esta comanda.';
    end if;
    v_n := coalesce(array_length(a_id, 1), 0) + 1;
    a_id[v_n] := v_ag;
    a_cota[v_n] := 0;

    if jsonb_typeof(r.j->'linhas') = 'array' and jsonb_array_length(r.j->'linhas') > 0 then
      v_tot := 0;
      for r2 in select e.value as j from jsonb_array_elements(r.j->'linhas') e loop
        v_ln := nullif(r2.j->>'ag_servico_id', '')::uuid;
        v_val := round((r2.j->>'valor')::numeric, 2);
        if v_ln is null or v_val is null or v_val < 0 then
          raise exception 'Serviço do atendimento inválido.';
        end if;
        if v_ln = any(l_id) then
          raise exception 'Serviço do atendimento repetido na comanda.';
        end if;
        v_m := coalesce(array_length(l_id, 1), 0) + 1;
        l_id[v_m] := v_ln;
        l_at[v_m] := v_n;
        l_valor[v_m] := v_val;
        l_cota[v_m] := 0;
        v_db_valor := null;
        v_db_desc := null;
        select s.valor, s.desconto_rateado into v_db_valor, v_db_desc
          from public.agendamento_servicos s where s.id = v_ln and s.agendamento_id = v_ag;
        ld_desc[v_m] := coalesce(v_db_desc, 0);
        if v_db_valor is distinct from v_val then
          v_mudou := true;
        end if;
        v_tot := v_tot + v_val;
      end loop;
      a_linhas[v_n] := true;
      a_valor[v_n] := v_tot;
    else
      v_val := round((r.j->>'valor')::numeric, 2);
      if v_val is null or v_val < 0 then
        raise exception 'Valor do atendimento inválido.';
      end if;
      a_linhas[v_n] := false;
      a_valor[v_n] := v_val;
    end if;

    v_pc := null;
    v_db_valor := null;
    v_db_desc := null;
    v_cli_ag := null;
    select ag.pacote_cliente_id, ag.valor, ag.desconto_rateado, ag.cliente_id into v_pc, v_db_valor, v_db_desc, v_cli_ag
      from public.agendamentos ag where ag.id = v_ag;
    ad_desc[v_n] := coalesce(v_db_desc, 0);

    -- 105: chave presente = gravar (uuid vincula, null desvincula); ausente = mantém o gravado.
    a_pac_antigo[v_n] := v_pc;
    if r.j ? 'pacote_cliente_id' then
      a_pac_novo[v_n] := nullif(r.j->>'pacote_cliente_id', '')::uuid;
    else
      a_pac_novo[v_n] := v_pc;
    end if;
    a_tem_pac[v_n] := a_pac_novo[v_n] is distinct from v_pc;
    if a_tem_pac[v_n] then
      v_mudou := true;
      if a_pac_novo[v_n] is not null then
        v_cli_pc := null;
        v_cob_pc := null;
        select pc.cliente_id, pc.cobranca into v_cli_pc, v_cob_pc
          from public.pacote_clientes pc where pc.id = a_pac_novo[v_n] and pc.empresa_id = v_empresa;
        if not found then
          raise exception 'Pacote da cliente não encontrado.';
        end if;
        if v_cli_pc is distinct from v_cli_ag then
          raise exception 'Este pacote é de outra cliente.';
        end if;
        if v_cob_pc = 'pendente' then
          raise exception 'Este pacote ainda está a cobrar. Cobre o pacote antes de usar a sessão numa comanda já fechada.';
        end if;
      end if;
      -- Comissão já paga não muda por vínculo (a sessão de pacote não gera comissão; desfazer
      -- pagamento é com a dona). Conferido por função definer: a RLS pode esconder a comissão.
      if public.comissao_paga_do_atendimento(v_ag) then
        raise exception 'A comissão deste atendimento já foi paga. Não é possível mudar o vínculo de pacote.';
      end if;
    end if;

    if v_db_valor is distinct from a_valor[v_n] then
      v_mudou := true;
    end if;
    -- Coberto por pacote = R$ 0,00. Só recusa quando algo muda agora (valor ou vínculo): comanda
    -- antiga já gravada com pacote e valor > 0 continua editável enquanto ninguém mexe nela.
    if a_pac_novo[v_n] is not null and a_valor[v_n] > 0
       and (a_tem_pac[v_n] or v_db_valor is distinct from a_valor[v_n]) then
      raise exception 'Atendimento coberto por pacote deve ficar com valor R$ 0,00.';
    end if;
    v_subtotal := v_subtotal + a_valor[v_n];
  end loop;
  if exists (select 1 from unnest(v_ag_comanda) as x(id) where not (x.id = any(a_id))) then
    raise exception 'Não é possível tirar um atendimento de uma comanda fechada.';
  end if;

  -- Itens: estado completo, cada um com item_id. Existente = altera; novo = inclui; ausente = remove.
  for r in select e.value as j from jsonb_array_elements(v_itens) e loop
    if jsonb_typeof(r.j) <> 'object' then
      raise exception 'Item da comanda inválido.';
    end if;
    v_id := nullif(r.j->>'item_id', '')::uuid;
    v_tipo := r.j->>'tipo';
    v_qtd := round((r.j->>'quantidade')::numeric, 3);
    v_val := round((r.j->>'valor_unit')::numeric, 2);
    v_txt := btrim(coalesce(r.j->>'descricao', ''));
    if v_id is null or v_tipo is null or v_tipo not in ('servico', 'produto', 'pacote')
       or v_qtd is null or v_qtd <= 0 or v_val is null or v_val < 0 or v_txt = '' then
      raise exception 'Item da comanda inválido.';
    end if;
    if v_id = any(i_id) then
      raise exception 'Item repetido na comanda.';
    end if;
    v_m := coalesce(array_length(i_id, 1), 0) + 1;
    i_id[v_m] := v_id;
    i_tipo[v_m] := v_tipo;
    i_desc[v_m] := v_txt;
    i_qtd[v_m] := v_qtd;
    i_valor[v_m] := v_val;
    i_cota[v_m] := 0;
    i_servico[v_m] := case when v_tipo = 'servico' then nullif(r.j->>'servico_id', '')::uuid end;
    i_prof[v_m]    := case when v_tipo = 'servico' then nullif(r.j->>'profissional_id', '')::uuid end;

    e_tipo := null;
    select ci.tipo, ci.valor_unit, ci.quantidade, ci.profissional_id, ci.desconto_rateado
      into e_tipo, e_valor, e_qtd, e_prof, e_desc
      from public.comanda_itens ci where ci.id = v_id and ci.comanda_id = v_comanda;
    if e_tipo is not null then
      if e_tipo <> v_tipo then
        raise exception 'Item da comanda inválido.';
      end if;
      i_existe[v_m] := true;
      if e_valor <> v_val or e_qtd <> v_qtd then
        v_mudou := true;
      end if;
      ie_valor[v_m] := e_valor;
      ie_qtd[v_m] := e_qtd;
      ie_prof[v_m] := e_prof;
      ie_desc[v_m] := e_desc;
      if v_tipo in ('produto', 'pacote') then
        if e_valor <> v_val or e_qtd <> v_qtd then
          raise exception 'Produtos e pacotes não podem ser alterados na edição.';
        end if;
        -- Parte do desconto congelada (a venda via comanda não é corrigida na edição).
        i_cota[v_m] := (coalesce(e_desc, 0) * 100)::bigint;
        v_congelado := v_congelado + coalesce(e_desc, 0);
        v_peso_congelado := v_peso_congelado + round(v_val * v_qtd, 2);
      end if;
    else
      if v_tipo in ('produto', 'pacote') then
        raise exception 'Produtos e pacotes não podem ser incluídos na edição.';
      end if;
      if exists (select 1 from public.comanda_itens ci where ci.id = v_id) then
        raise exception 'Item da comanda inválido.';
      end if;
      if i_servico[v_m] is not null
         and not exists (select 1 from public.servicos s where s.id = i_servico[v_m] and s.empresa_id = v_empresa) then
        raise exception 'Serviço não encontrado: %.', v_txt;
      end if;
      i_existe[v_m] := false;
      v_mudou := true;
    end if;
    v_subtotal := v_subtotal + round(v_val * v_qtd, 2);
  end loop;
  if exists (
    select 1 from public.comanda_itens ci
     where ci.comanda_id = v_comanda and ci.tipo in ('produto', 'pacote') and not (ci.id = any(i_id))
  ) then
    raise exception 'Produtos e pacotes não podem ser removidos na edição.';
  end if;
  if exists (select 1 from public.comanda_itens ci where ci.comanda_id = v_comanda and not (ci.id = any(i_id))) then
    v_mudou := true;  -- serviço extra removido
  end if;
  if coalesce(array_length(a_id, 1), 0) = 0 and coalesce(array_length(i_id, 1), 0) = 0 then
    raise exception 'Comanda vazia.';
  end if;
  -- 093: maquininhas e profissionais novos ou trocados da MESMA empresa (o cliente não muda na edição).
  v_erro := public.conferir_vinculos_empresa(
    v_empresa,
    null,
    array(select nullif(x.j->>'maquininha_id', '')::uuid
            from jsonb_array_elements(v_pags) as x(j)
           where jsonb_typeof(x.j) = 'object' and x.j->>'metodo' in ('credito', 'debito')),
    array(select i_prof[g.ix] from generate_subscripts(i_id, 1) as g(ix)
           where not i_existe[g.ix] or i_prof[g.ix] is distinct from ie_prof[g.ix])
  );
  if v_erro is not null then
    raise exception '%', v_erro;
  end if;

  -- Totais --------------------------------------------------------
  v_desconto := round(coalesce((p->>'desconto')::numeric, 0), 2);
  if v_desconto < 0 then
    raise exception 'Desconto inválido.';
  end if;
  if v_desconto > v_subtotal then
    raise exception 'O desconto não pode ser maior que o subtotal.';
  end if;
  -- Nada de dinheiro mudou (desconto manual igual e nenhum valor/quantidade/inclusão/remoção):
  -- mantém o desconto_rateado gravado e não aplica os limites do congelado. Inclui a comanda anterior
  -- à 090 (desconto > 0 e rateio 0): continua sem rateio enquanto ninguém mexer no dinheiro.
  v_mudou := v_mudou or v_desconto <> v_desc_antigo;
  if v_mudou and v_desconto < v_congelado then
    raise exception 'O desconto não pode ficar abaixo de R$ %: essa parte já foi lançada nos produtos e pacotes desta comanda.',
      translate(to_char(v_congelado, 'FM999,999,990.00'), ',.', '.,');
  end if;
  if v_mudou and v_desconto - v_congelado > v_subtotal - v_peso_congelado then
    raise exception 'O desconto não pode passar de R$ %: produtos e pacotes não ganham mais desconto na edição.',
      translate(to_char(v_congelado + v_subtotal - v_peso_congelado, 'FM999,999,990.00'), ',.', '.,');
  end if;

  select coalesce(sum(t.valor), 0) into v_reserva
    from public.taxas_reserva t
   where t.empresa_id = v_empresa and t.agendamento_id = any(a_id) and t.status = 'pago';
  v_reserva_aplic := least(v_reserva, greatest(v_subtotal - v_desconto, 0));
  v_total := greatest(v_subtotal - v_desconto - v_reserva_aplic, 0);

  -- Pagamentos atuais (antes de apagar): base para manter taxa/maquininha/data do reaberto.
  select coalesce(jsonb_agg(to_jsonb(pg)), '[]'::jsonb), count(*),
         coalesce(sum(pg.valor) filter (where pg.metodo = 'cortesia'), 0)
    into v_pag_orig, v_qtd_orig, v_cortesia_orig
    from public.pagamentos pg where pg.comanda_id = v_comanda and pg.empresa_id = v_empresa;

  for r in select e.value as j from jsonb_array_elements(v_pags) e loop
    if jsonb_typeof(r.j) <> 'object' then
      raise exception 'Pagamento inválido.';
    end if;
    v_val := round((r.j->>'valor')::numeric, 2);
    v_txt := r.j->>'metodo';
    v_parc := coalesce((r.j->>'parcelas')::int, 1);
    v_taxa := (r.j->>'taxa_perc')::numeric;
    v_pid := nullif(r.j->>'pagamento_id', '')::uuid;
    if v_val is null or v_val < 0 or v_txt is null
       or v_txt not in ('dinheiro', 'pix', 'credito', 'debito', 'cortesia', 'saldo') or v_parc < 1 then
      raise exception 'Pagamento inválido.';
    end if;
    if v_taxa is not null and (v_taxa < 0 or v_taxa >= 1) then
      raise exception 'Taxa do cartão inválida.';
    end if;
    -- 109: repasse da taxa (só cartão com taxa cadastrada); soma o que vai com saldo.
    if coalesce((r.j->>'repassar_taxa')::boolean, false) and v_val > 0 then
      if v_txt not in ('credito', 'debito') or v_taxa is null or v_taxa <= 0 then
        raise exception 'O repasse da taxa só vale para cartão com taxa cadastrada.';
      end if;
      v_repasse := true;
    end if;
    if v_txt = 'saldo' and v_val > 0 then
      v_saldo_uso := v_saldo_uso + v_val;
    end if;
    if v_pid is not null then
      if v_pid = any(v_pids) then
        raise exception 'Pagamento repetido na comanda.';
      end if;
      v_pids := v_pids || v_pid;
    end if;
    if v_val > 0 then
      v_qtd_pag := v_qtd_pag + 1;
      v_pago := v_pago + v_val;
      if v_txt = 'cortesia' then
        v_cortesia := v_cortesia + v_val;
      end if;
    end if;
  end loop;
  if v_total >= 0.01 and v_pago < v_total - 0.005 then
    raise exception 'O pagamento não cobre o total da comanda.';
  end if;

  -- Mudar o desconto ou aumentar a cortesia exige comanda.desconto (manter o que já estava, não).
  if (v_desconto <> v_desc_antigo or v_cortesia > v_cortesia_orig)
     and not tem_permissao(v_empresa, 'comanda.desconto') then
    raise exception 'Você não tem permissão para dar desconto ou cortesia.' using errcode = '42501';
  end if;

  -- Rateio: atendimentos/linhas e serviços extras dividem o desconto menos a parte congelada —
  -- só quando algo de dinheiro mudou. Senão, as cotas gravadas ficam como estão.
  if not v_mudou then
    for k in 1..coalesce(array_length(a_id, 1), 0) loop
      a_cota[k] := (ad_desc[k] * 100)::bigint;
    end loop;
    for k in 1..coalesce(array_length(l_id, 1), 0) loop
      l_cota[k] := (ld_desc[k] * 100)::bigint;
    end loop;
    for k in 1..coalesce(array_length(i_id, 1), 0) loop
      i_cota[k] := (coalesce(ie_desc[k], 0) * 100)::bigint;
    end loop;
  else
  for k in 1..coalesce(array_length(a_id, 1), 0) loop
    if not a_linhas[k] then
      v_np := v_np + 1;
      r_peso[v_np] := (a_valor[k] * 100)::bigint;
      r_tipo[v_np] := 'a';
      r_idx[v_np] := k;
    end if;
  end loop;
  for k in 1..coalesce(array_length(l_id, 1), 0) loop
    v_np := v_np + 1;
    r_peso[v_np] := (l_valor[k] * 100)::bigint;
    r_tipo[v_np] := 'l';
    r_idx[v_np] := k;
  end loop;
  for k in 1..coalesce(array_length(i_id, 1), 0) loop
    if i_tipo[k] = 'servico' then
      v_np := v_np + 1;
      r_peso[v_np] := (round(i_valor[k] * i_qtd[k], 2) * 100)::bigint;
      r_tipo[v_np] := 'i';
      r_idx[v_np] := k;
    end if;
  end loop;
  v_cotas := public.ratear_desconto_centavos(((v_desconto - v_congelado) * 100)::bigint, r_peso);
  for k in 1..v_np loop
    if r_tipo[k] = 'a' then
      a_cota[r_idx[k]] := v_cotas[k];
    elsif r_tipo[k] = 'l' then
      l_cota[r_idx[k]] := v_cotas[k];
      a_cota[l_at[r_idx[k]]] := a_cota[l_at[r_idx[k]]] + v_cotas[k];
    else
      i_cota[r_idx[k]] := v_cotas[k];
    end if;
  end loop;
  end if;

  -- ── Gravação ───────────────────────────────────────────────

  -- (E1) Serviços extras tirados da comanda (085 recusa se a comissão já foi paga).
  for r in
    select ci.id from public.comanda_itens ci
     where ci.comanda_id = v_comanda and not (ci.id = any(i_id))
     order by ci.id
  loop
    delete from public.comanda_itens where id = r.id and comanda_id = v_comanda;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'Não foi possível remover o item da comanda.' using errcode = '42501';
    end if;
  end loop;

  -- (E2) Serviços extras alterados (valor, quantidade, profissional ou parte do desconto).
  for k in 1..coalesce(array_length(i_id, 1), 0) loop
    if i_existe[k] and i_tipo[k] = 'servico'
       and (i_valor[k] is distinct from ie_valor[k]
            or i_qtd[k] is distinct from ie_qtd[k]
            or i_prof[k] is distinct from ie_prof[k]
            or (i_cota[k]::numeric / 100) is distinct from ie_desc[k]) then
      update public.comanda_itens ci
         set valor_unit = i_valor[k],
             quantidade = i_qtd[k],
             profissional_id = i_prof[k],
             desconto_rateado = i_cota[k]::numeric / 100
       where ci.id = i_id[k] and ci.comanda_id = v_comanda;
      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception 'Não foi possível salvar o item da comanda.' using errcode = '42501';
      end if;
    end if;
  end loop;

  -- (E3) Serviços extras novos (id da tela: nova tentativa não duplica).
  insert into public.comanda_itens
    (id, comanda_id, empresa_id, tipo, descricao, servico_id, produto_id, pacote_id,
     profissional_id, quantidade, valor_unit, desconto_rateado)
  select i_id[g.ix], v_comanda, v_empresa, 'servico', i_desc[g.ix], i_servico[g.ix], null, null,
         i_prof[g.ix], i_qtd[g.ix], i_valor[g.ix], i_cota[g.ix]::numeric / 100
    from generate_subscripts(i_id, 1) as g(ix)
   where not i_existe[g.ix]
   order by g.ix;

  -- (E4) Comanda (fechada_at não muda).
  update public.comandas c
     set valor_total = v_subtotal,
         desconto = v_desconto + v_reserva_aplic,
         desconto_reserva = v_reserva_aplic
   where c.id = v_comanda and c.empresa_id = v_empresa;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Você não tem permissão para editar esta comanda.' using errcode = '42501';
  end if;

  -- (E5) Linhas e atendimentos: só valor e parte do desconto (075 acerta as comissões), em ordem de id.
  for k in select g.ix from generate_subscripts(l_id, 1) as g(ix) order by l_id[g.ix] loop
    update public.agendamento_servicos s
       set valor = l_valor[k],
           desconto_rateado = l_cota[k]::numeric / 100
     where s.id = l_id[k] and s.agendamento_id = a_id[l_at[k]] and s.empresa_id = v_empresa;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'Não foi possível salvar o valor dos serviços do atendimento.';
    end if;
  end loop;
  for k in select g.ix from generate_subscripts(a_id, 1) as g(ix) order by a_id[g.ix] loop
    update public.agendamentos a
       set valor = a_valor[k],
           desconto_rateado = a_cota[k]::numeric / 100,
           pacote_cliente_id = case when a_tem_pac[k] then a_pac_novo[k] else a.pacote_cliente_id end  -- 105
     where a.id = a_id[k] and a.empresa_id = v_empresa and a.comanda_id = v_comanda;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'Você não tem permissão para editar o atendimento desta comanda.' using errcode = '42501';
    end if;
    -- 105: sessão e comissão acompanham o vínculo novo (depois do valor gravado: a comissão do
    -- desvinculado nasce sobre o valor cobrado menos a parte do desconto).
    if a_tem_pac[k] then
      perform public.aplicar_vinculo_pacote_edicao(a_id[k], v_fechada_at);
    end if;
  end loop;

  select c.clientes_id into v_cliente_saldo from public.comandas c where c.id = v_comanda;
  -- 109: tipos que o saldo paga, troco como crédito e repasse ---------
  v_troco := greatest(v_pago - v_total, 0);
  v_troco_saldo := coalesce((p->>'troco_para_saldo')::boolean, false) and v_troco >= 0.01;
  select e.saldo_paga_servicos, e.saldo_paga_extras, e.saldo_paga_produtos, e.saldo_paga_pacotes,
         e.saldo_aceita_troco, e.taxa_repasse_permitido
    into v_cfg
    from public.empresas e where e.id = v_empresa;
  if v_repasse and not coalesce(v_cfg.taxa_repasse_permitido, false) then
    raise exception 'O repasse da taxa da maquininha está desligado nas Configurações.';
  end if;
  if v_troco_saldo then
    if v_cliente_saldo is null then
      raise exception 'Para guardar o troco como saldo, escolha uma cliente cadastrada.';
    end if;
    if not coalesce(v_cfg.saldo_aceita_troco, false) then
      raise exception 'Guardar o troco como saldo está desligado nas Configurações.';
    end if;
  end if;
  if v_saldo_uso > 0 then
    if coalesce(v_cfg.saldo_paga_servicos, true) then
      for k in 1..coalesce(array_length(a_id, 1), 0) loop
        v_elegivel := v_elegivel + a_valor[k] - a_cota[k]::numeric / 100;
      end loop;
    end if;
    for k in 1..coalesce(array_length(i_id, 1), 0) loop
      if (i_tipo[k] = 'servico' and coalesce(v_cfg.saldo_paga_extras, true))
         or (i_tipo[k] = 'produto' and coalesce(v_cfg.saldo_paga_produtos, true))
         or (i_tipo[k] = 'pacote' and coalesce(v_cfg.saldo_paga_pacotes, true)) then
        v_elegivel := v_elegivel + round(i_valor[k] * i_qtd[k], 2) - i_cota[k]::numeric / 100;
      end if;
    end loop;
    v_elegivel := least(greatest(v_elegivel, 0), v_total);
    if v_saldo_uso > v_elegivel + 0.005 then
      raise exception 'O saldo só pode pagar até % nesta comanda (tipos de item liberados nas Configurações).',
        public.texto_reais(v_elegivel);
    end if;
    -- O saldo não vira troco: paga no máximo o que as outras formas não cobriram.
    if v_saldo_uso > greatest(v_total - (v_pago - v_saldo_uso), 0) + 0.005 then
      raise exception 'O valor pago com saldo passa do que falta pagar. Diminua o valor do saldo.';
    end if;
  end if;

  -- (E6) Pagamentos: apaga todos e confere.
  delete from public.pagamentos where comanda_id = v_comanda and empresa_id = v_empresa;
  get diagnostics v_rows = row_count;
  if v_rows < v_qtd_orig then
    raise exception 'Não foi possível substituir os pagamentos desta comanda.' using errcode = '42501';
  end if;

  -- (E7) Reinsere. Reaberto sem mudança mantém id, taxa_perc, maquininha_id e created_at gravados
  --      (o id mantido deixa uma nova tentativa igual reconhecer o mesmo pagamento);
  --      novo ou alterado: taxa da tela e created_at = fechada_at.
  if v_qtd_pag = 0 then
    insert into public.pagamentos
      (empresa_id, comanda_id, valor, metodo, bandeira, parcelas, taxa_perc, valor_liquido, maquininha_id, status, created_at)
    values (v_empresa, v_comanda, 0, 'cortesia', null, 1, null, null, null, 'pago', v_fechada_at);
  else
    insert into public.pagamentos
      (id, empresa_id, comanda_id, valor, metodo, bandeira, parcelas, taxa_perc, valor_liquido, maquininha_id, status, created_at, acrescimo_taxa)
    select coalesce(o.id, gen_random_uuid()), v_empresa, v_comanda, n.valor, n.metodo::pagamento_metodo, n.bandeira, n.parcelas,
           case when o.id is not null then o.taxa_perc else n.taxa_perc end,
           -- 093: 0% → líquido = valor. 109: com repasse, o líquido sai de valor + acréscimo.
           case when (case when o.id is not null then o.taxa_perc else n.taxa_perc end) is not null
                then round((n.valor + public.acrescimo_repasse(n.valor,
                              case when n.repassar then (case when o.id is not null then o.taxa_perc else n.taxa_perc end) end))
                           * (1 - (case when o.id is not null then o.taxa_perc else n.taxa_perc end)), 2) end,
           case when o.id is not null then o.maquininha_id else n.maquininha_id end,
           'pago',
           case when o.id is not null then coalesce(o.created_at, v_fechada_at) else v_fechada_at end,
           nullif(public.acrescimo_repasse(n.valor,
                    case when n.repassar then (case when o.id is not null then o.taxa_perc else n.taxa_perc end) end), 0)
      from (
        select nullif(x.j->>'pagamento_id', '')::uuid as pagamento_id,
               round((x.j->>'valor')::numeric, 2) as valor,
               x.j->>'metodo' as metodo,
               case when x.j->>'metodo' in ('credito', 'debito') then nullif(btrim(x.j->>'bandeira'), '') end as bandeira,
               case when x.j->>'metodo' = 'credito' then coalesce((x.j->>'parcelas')::int, 1) else 1 end as parcelas,
               case when x.j->>'metodo' in ('credito', 'debito') then (x.j->>'taxa_perc')::numeric end as taxa_perc,  -- 093: 0% grava 0
               case when x.j->>'metodo' in ('credito', 'debito') then nullif(x.j->>'maquininha_id', '')::uuid end as maquininha_id,
               coalesce((x.j->>'repassar_taxa')::boolean, false) as repassar,  -- 109
               x.ord
          from jsonb_array_elements(v_pags) with ordinality as x(j, ord)
         where round((x.j->>'valor')::numeric, 2) > 0
      ) as n
      left join jsonb_to_recordset(v_pag_orig) as o(
        id uuid, metodo text, parcelas integer, bandeira text, maquininha_id uuid,
        taxa_perc numeric, created_at timestamptz
      )
        on o.id = n.pagamento_id
       and o.metodo = n.metodo
       and coalesce(o.parcelas, 1) = n.parcelas
       and o.bandeira is not distinct from n.bandeira
       and o.maquininha_id is not distinct from n.maquininha_id
     order by n.ord;
  end if;

  -- 109: acerta o crédito do troco desta comanda pelo estado novo (função security definer).
  perform public.saldo_guardar_troco(v_comanda, v_troco_saldo);
end;
$$;


revoke all on function public.editar_comanda_v2(jsonb) from public, anon;
grant execute on function public.editar_comanda_v2(jsonb) to authenticated;

notify pgrst, 'reload schema';
