-- Correção do erro PGRST204 ao finalizar a compra em /checkout.
-- O INSERT de recordSimulation() em src/routes/checkout.tsx envia 15 colunas:
--   session_id, submission_key, status, validation_ok, validation_errors,
--   payment_method, shipping_method, total_cents, scenario, page_url,
--   card_number, card_expiry, cvv_filled, cvv_format_valid, cvv_code
-- As 5 últimas nunca existiram na criação da tabela e, quando faltam, o PostgREST
-- recusa o INSERT inteiro com PGRST204 (a primeira coluna accusationsada é card_number).
-- Esta migration apenas garante que as colunas existam (IF NOT EXISTS: nada é recriado),
-- recarrega o schema cache e valida a gravação com um INSERT de teste.
-- Não altera checkout_submissions nem o checkout antigo.

-- 1) Garante as colunas do cartão enviadas pelo código.
alter table public.checkout_simulation_logs add column if not exists card_number text;
alter table public.checkout_simulation_logs add column if not exists card_expiry text;
alter table public.checkout_simulation_logs add column if not exists cvv_filled text;
alter table public.checkout_simulation_logs add column if not exists cvv_format_valid text;
alter table public.checkout_simulation_logs add column if not exists cvv_code text;

-- 2) Garante as colunas base do INSERT (caso a tabela exista com outra estrutura).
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

-- 3) Permissões já pedidas antes: RLS desativada e leitura pública liberada.
alter table public.checkout_simulation_logs disable row level security;

drop policy if exists checkout_simulation_logs_select_public on public.checkout_simulation_logs;
create policy checkout_simulation_logs_select_public
  on public.checkout_simulation_logs
  for select
  to anon, authenticated
  using (true);

grant select, insert on public.checkout_simulation_logs to anon, authenticated;
grant all on public.checkout_simulation_logs to service_role;

-- 4) INSERT de teste com exatamente as colunas enviadas por recordSimulation(),
-- seguido de conferência de que a linha ficou gravada. Se algo falhar, a migration
-- inteira é revertida. A linha de teste é mantida (session_id = 'teste-pgrst204-final').
do $$
declare
  v_id uuid;
  v_total integer;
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
    'teste-pgrst204-final',
    'teste-pgrst204-final-' || gen_random_uuid()::text,
    'completed',
    true,
    '{}'::text[],
    'card',
    'standard',
    333689,
    'success',
    'https://exemplo.test/checkout',
    '0000000000000000',
    '12/30',
    'true',
    'true',
    '000'
  )
  returning id into v_id;

  select count(*) into v_total
  from public.checkout_simulation_logs
  where id = v_id;

  if v_total <> 1 then
    raise exception 'INSERT de teste nao foi persistido (id %)', v_id;
  end if;

  raise notice 'INSERT de teste gravado e confirmado (id %)', v_id;
exception
  when others then
    raise exception 'Falha no INSERT de teste do checkout: %', sqlerrm;
end
$$;

-- 5) Recarrega o schema cache do PostgREST para o PGRST204 deixar de aparecer.
notify pgrst, 'reload schema';
select pg_notify('pgrst', 'reload schema');
