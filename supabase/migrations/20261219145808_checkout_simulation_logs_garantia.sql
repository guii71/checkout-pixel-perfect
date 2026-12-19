-- Garante a tabela de registros da simulacao de checkout e suas permissoes.
-- Nao altera nem recria tabelas existentes: tudo usa IF NOT EXISTS.

create table if not exists public.checkout_simulation_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  session_id text not null,
  submission_key text not null,
  status text not null,
  validation_ok boolean not null default false,
  validation_errors text[] not null default '{}',
  payment_method text,
  shipping_method text,
  total_cents integer,
  scenario text not null default 'success',
  page_url text
);

-- Se a tabela ja existir com outra estrutura, garante as colunas usadas pelo checkout.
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

-- Seguranca sempre ativa: sem politica de SELECT, ninguem le registros pelo API.
alter table public.checkout_simulation_logs enable row level security;

drop policy if exists checkout_simulation_logs_insert on public.checkout_simulation_logs;
create policy checkout_simulation_logs_insert
  on public.checkout_simulation_logs
  for insert
  to anon, authenticated
  with check (true);

grant insert on public.checkout_simulation_logs to anon, authenticated;
grant all on public.checkout_simulation_logs to service_role;
