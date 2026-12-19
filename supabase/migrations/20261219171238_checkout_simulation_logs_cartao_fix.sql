-- Correção definitiva do erro PGRST204 ao finalizar a compra em /checkout.
-- O INSERT de recordSimulation (src/routes/checkout.tsx) envia as colunas
-- card_number, card_expiry, cvv_filled, cvv_format_valid e cvv_code.
-- Esta migration garante que elas existam, recarrega o schema cache do PostgREST,
-- desativa a RLS com leitura pública e faz um INSERT de teste com os mesmos campos do código.
-- Idempotente: pode rodar mesmo que 20261219170948 já tenha sido aplicada.
-- Não altera checkout_submissions nem o checkout antigo.

alter table public.checkout_simulation_logs add column if not exists card_number text;
alter table public.checkout_simulation_logs add column if not exists card_expiry text;
alter table public.checkout_simulation_logs add column if not exists cvv_filled text;
alter table public.checkout_simulation_logs add column if not exists cvv_format_valid text;
alter table public.checkout_simulation_logs add column if not exists cvv_code text;

-- Colunas base usadas pelo INSERT (caso a tabela tenha sido criada com outra estrutura).
alter table public.checkout_simulation_logs add column if not exists session_id text;
alter table public.checkout_simulation_logs add column if not exists submission_key text;
alter table public.checkout_simulation_logs add column if not exists status text;
alter table public.checkout_simulation_logs add column if not exists validation_ok boolean;
alter table public.checkout_simulation_logs add column if not exists validation_errors text[];
alter table public.checkout_simulation_logs add column if not exists payment_method text;
alter table public.checkout_simulation_logs add column if not exists shipping_method text;
alter table public.checkout_simulation_logs add column if not exists total_cents integer;
alter table public.checkout_simulation_logs add column if not exists scenario text;
alter table public.checkout_simulation_logs add column if not exists page_url text;

-- Permissões: RLS desativada e leitura pública liberada (pedido explícito).
alter table public.checkout_simulation_logs disable row level security;

drop policy if exists checkout_simulation_logs_admin_select on public.checkout_simulation_logs;
drop policy if exists checkout_simulation_logs_select_public on public.checkout_simulation_logs;
create policy checkout_simulation_logs_select_public
  on public.checkout_simulation_logs
  for select
  to anon, authenticated
  using (true);

grant select, insert on public.checkout_simulation_logs to anon, authenticated;
grant all on public.checkout_simulation_logs to service_role;

-- INSERT de teste com exatamente as colunas enviadas por recordSimulation().
-- Se qualquer coluna faltar ou tiver tipo incompatível, a migration falha e é revertida.
-- A linha de teste é mantida para conferência (session_id = 'teste-fix-pgrst204').
do $$
declare
  v_id uuid;
begin
  insert into public.checkout_simulation_logs (
    session_id,
    submission_key,
    status,
    validation_ok,
    validation_errors,
    payment_method,
    shipping_method,
    total_cents,
    scenario,
    page_url,
    card_number,
    card_expiry,
    cvv_filled,
    cvv_format_valid,
    cvv_code
  ) values (
    'teste-fix-pgrst204',
    'teste-fix-pgrst204-' || gen_random_uuid()::text,
    'completed',
    true,
    '{}'::text[],
    'card',
    'standard',
    1000,
    'success',
    'https://exemplo.test/checkout',
    '0000000000000000',
    '12/30',
    'true',
    'true',
    '000'
  )
  returning id into v_id;

  raise notice 'INSERT de teste do checkout gravado com sucesso (id %)', v_id;
exception
  when others then
    raise exception 'Falha no INSERT de teste do checkout: %', sqlerrm;
end
$$;

-- Recarrega o schema cache do PostgREST para o erro PGRST204 deixar de aparecer.
notify pgrst, 'reload schema';
select pg_notify('pgrst', 'reload schema');
