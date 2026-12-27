-- ============================================================
-- MIGRATION 113 — Trava de acesso no banco e últimos acessos
--
-- POR QUÊ
--   1) Nada registrava quem entrou na conta.
--   2) Cinco escritas/leituras ainda não conferiam vínculo ativo ou permissão:
--      - logos (storage): qualquer conta logada trocava ou apagava a logo de outra empresa;
--      - vendas/venda_itens INSERT: qualquer membro, mesmo sem nenhuma permissão de venda;
--      - financeiro_ajustes_mensais SELECT: qualquer membro lia a receita dos meses importados;
--      - taxas_reserva INSERT: qualquer membro, em atendimento de outra profissional;
--      - agendamentos/comissoes SELECT: quem foi desativada continuava lendo o que era dela.
--
-- O QUE FAZ
--   - acessos_login: uma linha por login, gravada por trigger em auth.users (last_sign_in_at).
--     Vale para web e app e não depende da tela. Erro ao registrar NUNCA impede o login.
--     Renovar a sessão não conta. Guarda 90 dias por pessoa.
--   - Permissão nova 'equipe.ver_acessos' (desligada para gestora e profissional; a dona sempre vê).
--   - listar_ultimos_acessos(empresa): os 5 logins mais recentes de quem é da empresa. É o único
--     caminho de leitura: a tabela não tem policy.
--   - Aperta as policies acima.
--
-- Idempotente. Aplicar depois da 112.
--
-- Rollback:
--   drop trigger if exists trg_registrar_login on auth.users;
--   drop function if exists public.fn_registrar_login();
--   drop function if exists public.listar_ultimos_acessos(uuid);
--   drop table if exists public.acessos_login;
--   delete from public.permissoes_papel where chave = 'equipe.ver_acessos';
--   delete from public.permissoes_membro where chave = 'equipe.ver_acessos';
--   Recriar permissoes_chaves/permissao_padrao e "agendamentos: ver"/"comissoes: ver" como na 083,
--   "vendas: membro insere"/"venda_itens: membro insere" como na 093, "taxas_reserva: membro insere"
--   como na 054, "financeiro_ajustes_mensais: membro ve" como na 040 e as três "logos: ..." como na 013.
--   notify pgrst, 'reload schema';
-- ============================================================

-- ── 1. Catálogo de permissões (espelho de shared/permissoes.ts) ──
create or replace function public.permissoes_chaves()
returns text[] language sql immutable as $$
  select array[ -- @chaves
    'agenda.ver_equipe', 'agenda.gerenciar_outras', 'agenda.excluir', 'agenda.aprovar_bloqueios',
    'clientes.ver_todas', 'clientes.cadastrar', 'clientes.editar', 'clientes.arquivar', 'clientes.excluir',
    'anamnese.ver', 'anamnese.editar',
    'comanda.fechar', 'comanda.desconto', 'comanda.editar_fechada',
    'vendas.acessar',
    'servicos.gerenciar', 'pacotes.gerenciar', 'pacotes.vender',
    'estoque.acessar',
    'financeiro.ver', 'despesas.gerenciar', 'taxas.marcar_pagas', 'financeiro.fechamentos',
    'equipe.gerenciar', 'equipe.ver_acessos', 'comissoes.ver_todas', 'comissoes.pagar',
    'config.taxas'
  ]::text[];
$$;

create or replace function public.permissao_padrao(p_papel text, p_chave text)
returns boolean language sql immutable as $$
  select p_chave = any (public.permissoes_chaves()) and case p_papel
    when 'gestor' then not (p_chave = any (array[ -- @padrao-gestor-negado
      'clientes.excluir', 'equipe.ver_acessos'
    ]::text[]))
    when 'profissional' then p_chave = any (array[ -- @padrao-profissional
      'clientes.ver_todas', 'clientes.cadastrar', 'clientes.editar', 'anamnese.ver', 'anamnese.editar',
      'comanda.fechar', 'comanda.desconto', 'comanda.editar_fechada', 'pacotes.vender'
    ]::text[])
    else false
  end;
$$;

-- ── 2. Registro de logins ─────────────────────────────────────
create table if not exists public.acessos_login (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references public.users(id) on delete cascade,
  entrou_em timestamptz not null default now()
);
create index if not exists idx_acessos_login_user on public.acessos_login (user_id, entrou_em desc);

-- Sem policy: ninguém lê nem grava direto, só pelas funções abaixo.
alter table public.acessos_login enable row level security;
revoke all on public.acessos_login from public, anon, authenticated;

create or replace function public.fn_registrar_login()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    insert into public.acessos_login (user_id, entrou_em) values (new.id, new.last_sign_in_at);
    delete from public.acessos_login
     where user_id = new.id and entrou_em < now() - interval '90 days';
  exception when others then
    -- O histórico é acessório: a falha dele não pode impedir ninguém de entrar.
    raise warning 'acessos_login: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function public.fn_registrar_login() from public, anon, authenticated;

drop trigger if exists trg_registrar_login on auth.users;
create trigger trg_registrar_login
  after update of last_sign_in_at on auth.users
  for each row
  when (new.last_sign_in_at is not null and new.last_sign_in_at is distinct from old.last_sign_in_at)
  execute function public.fn_registrar_login();

create or replace function public.listar_ultimos_acessos(p_empresa uuid)
returns table (id uuid, user_id uuid, nome text, papel text, ativo boolean, entrou_em timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.tem_permissao(p_empresa, 'equipe.ver_acessos') then
    raise exception 'Você não tem permissão para ver os últimos acessos.' using errcode = '42501';
  end if;
  return query
    select a.id, a.user_id, u.nome::text,
           case when e.owner_id = a.user_id then 'owner' else m.role::text end,
           (e.owner_id = a.user_id or coalesce(m.ativo, false)),
           a.entrou_em
      from public.acessos_login a
      join public.users u on u.id = a.user_id
      join public.empresas e on e.id = p_empresa
      left join lateral (
        select em.role, em.ativo from public.empresa_membros em
         where em.empresa_id = p_empresa and em.user_id = a.user_id
         order by em.ativo desc limit 1
      ) m on true
     where e.owner_id = a.user_id or m.role is not null
     order by a.entrou_em desc, a.id desc
     limit 5;
end;
$$;
revoke all on function public.listar_ultimos_acessos(uuid) from public, anon;
grant execute on function public.listar_ultimos_acessos(uuid) to authenticated;

-- ── 3. Quem foi desativada não lê mais nada da empresa ────────
drop policy if exists "agendamentos: ver" on public.agendamentos;
create policy "agendamentos: ver" on public.agendamentos for select
  using (
    empresa_id in (select minha_empresas())
    and (profissional_id = auth.uid() or tem_permissao(empresa_id, 'agenda.ver_equipe'))
  );

drop policy if exists "comissoes: ver" on public.comissoes;
create policy "comissoes: ver" on public.comissoes for select
  using (
    empresa_id in (select minha_empresas())
    and (profissional_id = auth.uid() or tem_permissao(empresa_id, 'comissoes.ver_todas'))
  );

-- ── 4. Vendas: só quem pode vender por algum caminho ──────────
-- Venda avulsa (vendas.acessar), produto ou pacote na comanda (comanda.fechar) e pacote (pacotes.vender).
drop policy if exists "vendas: membro insere" on public.vendas;
create policy "vendas: membro insere" on public.vendas for insert
  with check (tem_permissao(empresa_id, 'vendas.acessar')
    or tem_permissao(empresa_id, 'comanda.fechar')
    or tem_permissao(empresa_id, 'pacotes.vender'));

drop policy if exists "venda_itens: membro insere" on public.venda_itens;
create policy "venda_itens: membro insere" on public.venda_itens for insert
  with check (tem_permissao(empresa_id, 'vendas.acessar')
    or tem_permissao(empresa_id, 'comanda.fechar')
    or tem_permissao(empresa_id, 'pacotes.vender'));

-- ── 5. Fechamentos mensais: números da empresa ────────────────
drop policy if exists "financeiro_ajustes_mensais: membro ve" on public.financeiro_ajustes_mensais;
create policy "financeiro_ajustes_mensais: membro ve" on public.financeiro_ajustes_mensais for select
  using (tem_permissao(empresa_id, 'financeiro.ver') or tem_permissao(empresa_id, 'financeiro.fechamentos'));

-- ── 6. Taxa de reserva: mesma regra de criar o atendimento ────
drop policy if exists "taxas_reserva: membro insere" on public.taxas_reserva;
create policy "taxas_reserva: membro insere" on public.taxas_reserva for insert
  with check (
    empresa_id in (select minha_empresas())
    and exists (select 1 from public.agendamentos a
                 where a.id = taxas_reserva.agendamento_id
                   and a.empresa_id = taxas_reserva.empresa_id
                   and (a.profissional_id = auth.uid() or tem_permissao(a.empresa_id, 'agenda.gerenciar_outras')))
  );

-- ── 7. Logos: só a dona, e só a da própria empresa ────────────
-- Nome do arquivo: empresa_<id da empresa>_<instante>.<ext> (caminhoLogoEmpresa).
create or replace function public.pode_gravar_logo(p_nome text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.eh_dona_da_empresa(substring(p_nome from
    '^empresa_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_')::uuid), false);
$$;
revoke all on function public.pode_gravar_logo(text) from public, anon;
grant execute on function public.pode_gravar_logo(text) to authenticated;

drop policy if exists "logos: autenticado envia" on storage.objects;
create policy "logos: autenticado envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.pode_gravar_logo(name));
drop policy if exists "logos: autenticado atualiza" on storage.objects;
create policy "logos: autenticado atualiza" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.pode_gravar_logo(name))
  with check (bucket_id = 'logos' and public.pode_gravar_logo(name));
drop policy if exists "logos: autenticado deleta" on storage.objects;
create policy "logos: autenticado deleta" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.pode_gravar_logo(name));

notify pgrst, 'reload schema';
