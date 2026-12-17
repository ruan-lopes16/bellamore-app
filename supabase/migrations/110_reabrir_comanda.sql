-- 110_reabrir_comanda.sql
-- Desfaz o fechamento de uma comanda (fechada por engano): tudo ou nada, numa transação.
-- Os atendimentos voltam para 'confirmado' sem comanda (aparecem de novo na agenda e na Comanda, e a
-- data pode ser trocada); o que fechar_comanda (109) gravou é desfeito:
--   - comissões pendentes (atendimentos: trg_desfaz_conclusao_sem_comanda da 094; extras: trigger da 085);
--   - sessões de pacote usadas (pacote_uso, pela mesma trigger da 094);
--   - taxa de reserva pendente encerrada na conclusão volta a 'pendente' (reter_taxa_reserva, 100);
--   - produtos voltam ao estoque com movimento de ENTRADA "Estorno da comanda reaberta" (histórico fica);
--   - venda de produtos e venda de pacotes da comanda saem do faturamento;
--   - pacote novo vendido na comanda é apagado; pacote "a cobrar" volta a 'pendente';
--   - pagamentos apagados (saldo usado volta à cliente pela cascata da 108); troco guardado é retirado.
-- Recusa (sem gravar nada) se: comissão já paga; pacote vendido nela já usado/ligado a outro atendimento;
-- troco guardado já gasto; comanda antiga (antes da 090/096) com produto ou pacote sem vínculo gravado.
-- Permissão: comanda.editar_fechada. Sem gestora/dona nem agenda.gerenciar_outras, só comanda inteira da
-- própria profissional (mesma regra de visibilidade da edição).
--
-- Rollback: drop function if exists public.reabrir_comanda(uuid, uuid); notify pgrst, 'reload schema';

create or replace function public.reabrir_comanda(p_empresa uuid, p_comanda uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c          record;
  v_n          int;
  v_venda_prod uuid;
  v_tem_prod   boolean;
  r            record;
begin
  if auth.uid() is null or p_empresa is null or p_comanda is null
     or not (p_empresa in (select minha_empresas())) then
    raise exception 'Você não faz parte desta empresa.' using errcode = '42501';
  end if;
  if not tem_permissao(p_empresa, 'comanda.editar_fechada') then
    raise exception 'Você não tem permissão para reabrir comanda fechada.' using errcode = '42501';
  end if;

  select c.id, c.empresa_id, c.clientes_id, c.fechada_at, c.status::text as status
    into v_c
    from comandas c where c.id = p_comanda
     for update;
  if v_c.id is null or v_c.empresa_id <> p_empresa then
    raise exception 'Comanda não encontrada.';
  end if;

  -- Visibilidade igual à da edição: quem não gerencia a equipe só reabre comanda inteiramente sua.
  if not (is_gestor_ou_owner(p_empresa) or tem_permissao(p_empresa, 'agenda.gerenciar_outras')) then
    if exists (select 1 from agendamentos a where a.comanda_id = p_comanda and a.profissional_id <> auth.uid())
       or exists (select 1 from comanda_itens ci where ci.comanda_id = p_comanda
                   and ci.profissional_id is not null and ci.profissional_id <> auth.uid()) then
      raise exception 'Esta comanda tem atendimento de outra profissional. Peça à dona ou à gestora para reabrir.'
        using errcode = '42501';
    end if;
  end if;

  -- Comissão já paga (atendimentos e extras): não desfaz.
  if exists (select 1 from comissoes cm
              where cm.status = 'pago'
                and (cm.agendamento_id in (select a.id from agendamentos a where a.comanda_id = p_comanda)
                     or cm.comanda_item_id in (select ci.id from comanda_itens ci where ci.comanda_id = p_comanda))) then
    raise exception 'A comissão de um atendimento desta comanda já foi paga. Não é possível reabrir.';
  end if;

  -- Produtos: a venda e a baixa precisam estar ligadas (fechar_comanda grava a venda no mesmo instante).
  v_tem_prod := exists (select 1 from comanda_itens ci where ci.comanda_id = p_comanda and ci.tipo = 'produto');
  if v_tem_prod then
    select count(*), min(v.id::text)::uuid into v_n, v_venda_prod
      from vendas v
     where v.empresa_id = p_empresa and v.observacao = 'Via comanda'
       and v.created_at = v_c.fechada_at
       and v.cliente_id is not distinct from v_c.clientes_id;
    if v_n <> 1 or not exists (select 1 from estoque_movimentos m where m.comanda_id = p_comanda) then
      raise exception 'Esta comanda é antiga e tem produtos sem vínculo gravado. Não é possível reabrir; edite a comanda.';
    end if;
  end if;
  if exists (select 1 from comanda_itens ci where ci.comanda_id = p_comanda and ci.tipo = 'pacote')
     and not exists (select 1 from pacote_clientes pc where pc.comanda_id = p_comanda) then
    raise exception 'Esta comanda é antiga e tem pacote sem vínculo gravado. Não é possível reabrir; edite a comanda.';
  end if;

  -- (1) Troco guardado como saldo sai antes (recusa se já foi gasto).
  perform public.saldo_guardar_troco(p_comanda, false);

  -- (2) Pagamentos (o uso de saldo volta à cliente: saldo_movimentos.pagamento_id on delete cascade).
  delete from pagamentos where comanda_id = p_comanda and empresa_id = p_empresa;

  -- (3) Atendimentos, em ordem de id. Primeiro solta a comanda (a trava da 094 olha old.comanda_id);
  --     depois sai de Concluído: a 094 apaga comissão pendente e pacote_uso, a 100 reabre a taxa de reserva.
  for r in select a.id from agendamentos a where a.comanda_id = p_comanda order by a.id for update loop
    update agendamentos set comanda_id = null, desconto_rateado = 0 where id = r.id;
    update agendamentos set status = 'confirmado' where id = r.id;
    update agendamento_servicos set desconto_rateado = 0 where agendamento_id = r.id;
  end loop;

  -- (4) Pacotes cobrados nesta comanda.
  perform set_config('app.pacote_rpc', 'on', true);
  for r in select pc.id, pc.venda_id, pc.pacote_id, pc.valor_pago,
                  (pc.created_at = v_c.fechada_at) as novo
             from pacote_clientes pc where pc.comanda_id = p_comanda order by pc.id for update loop
    if r.novo then
      if exists (select 1 from pacote_uso pu where pu.pacote_cliente_id = r.id) then
        raise exception 'Um pacote vendido nesta comanda já foi usado em outro atendimento. Não é possível reabrir.';
      end if;
      if exists (select 1 from agendamentos a where a.pacote_cliente_id = r.id and a.comanda_id is not null) then
        raise exception 'Um pacote vendido nesta comanda já está ligado a outro atendimento. Não é possível reabrir.';
      end if;
      update agendamentos set pacote_cliente_id = null where pacote_cliente_id = r.id and empresa_id = p_empresa;
      delete from pacote_clientes where id = r.id;
    else
      -- "A cobrar": volta a pendente com o valor combinado (o da linha do item, antes do rateio).
      update pacote_clientes pc
         set cobranca = 'pendente', venda_id = null, comanda_id = null,
             valor_pago = coalesce((select ci.valor_unit from comanda_itens ci
                                     where ci.comanda_id = p_comanda and ci.tipo = 'pacote'
                                       and ci.pacote_id = r.pacote_id and ci.quantidade = 1
                                       and round(ci.valor_unit - coalesce(ci.desconto_rateado, 0), 2) = r.valor_pago
                                     limit 1), pc.valor_pago)
       where pc.id = r.id;
    end if;
  end loop;
  delete from vendas v
   where v.empresa_id = p_empresa and v.observacao = 'Pacote(s) via comanda'
     and v.created_at = v_c.fechada_at
     and not exists (select 1 from pacote_clientes pc where pc.venda_id = v.id)
     and not exists (select 1 from pagamentos pg where pg.venda_id = v.id);

  -- (5) Produtos: estorno no estoque (mesma trava da 087/088, em ordem de id) e a venda sai.
  if v_tem_prod then
    for r in select distinct m.produto_id from estoque_movimentos m
              where m.comanda_id = p_comanda and m.tipo = 'saida' order by m.produto_id loop
      perform pg_advisory_xact_lock(hashtextextended('venda_estoque:' || r.produto_id::text, 0));
    end loop;
    insert into estoque_movimentos (empresa_id, produto_id, tipo, quantidade, motivo)
    select m.empresa_id, m.produto_id, 'entrada', m.quantidade,
           'Estorno da comanda reaberta — ' || coalesce(nullif(split_part(m.motivo, ' — ', 2), ''), 'produto')
      from estoque_movimentos m
     where m.comanda_id = p_comanda and m.tipo = 'saida'
     order by m.produto_id, m.id;
    delete from venda_itens where venda_id = v_venda_prod and empresa_id = p_empresa;
    delete from vendas where id = v_venda_prod and empresa_id = p_empresa;
  end if;

  -- (6) A comanda (itens em cascata; a trigger da 085 apaga a comissão pendente de cada extra).
  delete from comandas where id = p_comanda and empresa_id = p_empresa;
end;
$$;

revoke all on function public.reabrir_comanda(uuid, uuid) from public, anon;
grant execute on function public.reabrir_comanda(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
