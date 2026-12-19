-- Registro das simulações de checkout (ambiente de simulação).
-- Guarda apenas metadados da sessão e o resultado da validação.
-- Nenhum dado de cartão (número, validade, código de segurança ou titular) é armazenado.

create table if not exists public.checkout_simulation_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  session_id text not null,
  submission_key text not null,
  status text not null check (status in ('completed', 'validation_error', 'failed')),
  validation_ok boolean not null default false,
  validation_errors text[] not null default '{}'::text[],
  payment_method text,
  shipping_method text,
  total_cents integer check (total_cents is null or total_cents >= 0),
  scenario text,
  page_url text
);

-- Evita registro duplicado da mesma tentativa de confirmação.
create unique index if not exists checkout_simulation_logs_submission_key_idx
  on public.checkout_simulation_logs (submission_key);

create index if not exists checkout_simulation_logs_created_at_idx
  on public.checkout_simulation_logs (created_at desc);

alter table public.checkout_simulation_logs enable row level security;

-- Visitantes podem apenas registrar a própria simulação; não conseguem ler nada.
drop policy if exists checkout_simulation_logs_insert_public on public.checkout_simulation_logs;
create policy checkout_simulation_logs_insert_public
  on public.checkout_simulation_logs
  for insert
  to anon, authenticated
  with check (true);

-- A leitura dos registros fica restrita a usuários administradores.
drop policy if exists checkout_simulation_logs_admin_select on public.checkout_simulation_logs;
create policy checkout_simulation_logs_admin_select
  on public.checkout_simulation_logs
  for select
  to authenticated
  using (public.is_admin());
