-- 107_pagamento_metodo_saldo.sql
-- Método "saldo" (saldo da cliente usado na comanda). Arquivo separado: um valor novo de enum
-- não pode ser usado na mesma transação em que foi criado.
do $$
begin
  if exists (select 1 from pg_type where typname = 'pagamento_metodo') then
    alter type public.pagamento_metodo add value if not exists 'saldo';
  end if;
end $$;
