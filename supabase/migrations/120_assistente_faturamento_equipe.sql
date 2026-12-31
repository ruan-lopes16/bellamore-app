-- ============================================================
-- MIGRATION 120 — Permissão "Ver o faturamento da equipe no Assistente"
--
-- O QUE FAZ
--   Permissão nova 'assistente.faturamento_equipe', desligada para gestora e profissional.
--   Sem ela, o Assistente da gestora mostra só quantidades (agenda, atendimentos, faltas).
--   Não muda nenhuma tabela nem policy: as telas e o banco continuam como estão.
--
-- Idempotente. Aplicar depois da 119.
--
-- Rollback:
--   delete from public.permissoes_papel where chave = 'assistente.faturamento_equipe';
--   delete from public.permissoes_membro where chave = 'assistente.faturamento_equipe';
--   Recriar permissoes_chaves/permissao_padrao como na 119.
--   notify pgrst, 'reload schema';
-- ============================================================

-- Catálogo de permissões (espelho de shared/permissoes.ts)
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
    'assistente.usar', 'assistente.faturamento_equipe',
    'config.taxas'
  ]::text[];
$$;

create or replace function public.permissao_padrao(p_papel text, p_chave text)
returns boolean language sql immutable as $$
  select p_chave = any (public.permissoes_chaves()) and case p_papel
    when 'gestor' then not (p_chave = any (array[ -- @padrao-gestor-negado
      'clientes.excluir', 'equipe.ver_acessos', 'assistente.faturamento_equipe'
    ]::text[]))
    when 'profissional' then p_chave = any (array[ -- @padrao-profissional
      'clientes.ver_todas', 'clientes.cadastrar', 'clientes.editar', 'anamnese.ver', 'anamnese.editar',
      'comanda.fechar', 'comanda.desconto', 'comanda.editar_fechada', 'pacotes.vender'
    ]::text[])
    else false
  end;
$$;

notify pgrst, 'reload schema';
