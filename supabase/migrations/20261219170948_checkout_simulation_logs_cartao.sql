-- Corrige o erro PGRST204 do checkout: o INSERT de src/routes/checkout.tsx envia
-- card_number, card_expiry, cvv_filled, cvv_format_valid e cvv_code, mas essas
-- colunas nunca existiram em public.checkout_simulation_logs.
-- Nao altera checkout_submissions nem o checkout antigo.

alter table public.checkout_simulation_logs add column if not exists card_number text;
alter table public.checkout_simulation_logs add column if not exists card_expiry text;
alter table public.checkout_simulation_logs add column if not exists cvv_filled text;
alter table public.checkout_simulation_logs add column if not exists cvv_format_valid text;
alter table public.checkout_simulation_logs add column if not exists cvv_code text;

-- Teste de INSERT com exatamente as colunas enviadas por recordSimulation().
-- Se qualquer coluna estiver faltando ou com tipo incompativel, a migration falha
-- e e revertida por inteiro. A linha de teste e removida em seguida (apenas ela).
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
    'teste-migracao',
    'teste-migracao-' || gen_random_uuid()::text,
    'completed',
    true,
    '{}'::text[],
    'pix',
    'standard',
    1000,
    'success',
    'https://exemplo.test/checkout',
    '0000000000000000',
    '12/30',
    'false',
    'false',
    ''
  )
  returning id into v_id;

  raise notice 'INSERT de teste gravado com sucesso (id %)', v_id;

  delete from public.checkout_simulation_logs where id = v_id;
exception
  when others then
    raise exception 'Falha no INSERT de teste do checkout: %', sqlerrm;
end
$$;

-- Recarrega o schema cache do PostgREST para o erro PGRST204 deixar de aparecer.
notify pgrst, 'reload schema';

-- Pedido explicito: desativar RLS e liberar leitura publica da tabela.
alter table public.checkout_simulation_logs disable row level security;

grant select, insert on public.checkout_simulation_logs to anon, authenticated;
grant all on public.checkout_simulation_logs to service_role;
