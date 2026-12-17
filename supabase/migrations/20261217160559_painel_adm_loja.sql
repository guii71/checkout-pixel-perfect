-- Painel administrativo da loja: produtos, imagens, conteudo, perfil do vendedor e permissoes.
-- Somente objetos novos; nao altera nem remove nada existente.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Papeis de usuario (administradores)
-- ---------------------------------------------------------------
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin')),
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role = 'admin'
  );
$$;

drop policy if exists user_roles_select_own on public.user_roles;
create policy user_roles_select_own on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists user_roles_admin_write on public.user_roles;
create policy user_roles_admin_write on public.user_roles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------
-- Atualizacao automatica de updated_at
-- ---------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------
-- Produtos
-- ---------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text,
  description text,
  price_cents integer not null default 0 check (price_cents >= 0),
  promo_price_cents integer check (promo_price_cents is null or promo_price_cents >= 0),
  discount_percent integer not null default 0 check (discount_percent between 0 and 100),
  category text,
  tags text[] not null default '{}',
  stock integer not null default 0 check (stock >= 0),
  available boolean not null default true,
  active boolean not null default true,
  display_order integer not null default 0,
  main_image_url text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.products enable row level security;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop policy if exists products_public_select on public.products;
create policy products_public_select on public.products
  for select to anon, authenticated
  using (active = true or public.is_admin());

drop policy if exists products_admin_write on public.products;
create policy products_admin_write on public.products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------
-- Imagens dos produtos (ate 10 por produto, controlado pelo painel)
-- ---------------------------------------------------------------
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null,
  alt_text text,
  position integer not null default 0,
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.product_images enable row level security;

create index if not exists product_images_product_position_idx
  on public.product_images (product_id, position);

drop policy if exists product_images_public_select on public.product_images;
create policy product_images_public_select on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and (p.active = true or public.is_admin())
    )
  );

drop policy if exists product_images_admin_write on public.product_images;
create policy product_images_admin_write on public.product_images
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------
-- Secoes e conteudo da loja (banners, textos, destaques, rodape)
-- ---------------------------------------------------------------
create table if not exists public.store_sections (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text,
  subtitle text,
  body text,
  image_url text,
  image_alt text,
  position integer not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.store_sections enable row level security;

drop trigger if exists store_sections_set_updated_at on public.store_sections;
create trigger store_sections_set_updated_at
  before update on public.store_sections
  for each row execute function public.set_updated_at();

drop policy if exists store_sections_public_select on public.store_sections;
create policy store_sections_public_select on public.store_sections
  for select to anon, authenticated
  using (visible = true or public.is_admin());

drop policy if exists store_sections_admin_write on public.store_sections;
create policy store_sections_admin_write on public.store_sections
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------
-- Configuracoes gerais da loja
-- ---------------------------------------------------------------
create table if not exists public.store_settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.store_settings enable row level security;

drop trigger if exists store_settings_set_updated_at on public.store_settings;
create trigger store_settings_set_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();

drop policy if exists store_settings_public_select on public.store_settings;
create policy store_settings_public_select on public.store_settings
  for select to anon, authenticated
  using (true);

drop policy if exists store_settings_admin_write on public.store_settings;
create policy store_settings_admin_write on public.store_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------
-- Perfil do vendedor
-- ---------------------------------------------------------------
create table if not exists public.seller_profile (
  id boolean primary key default true check (id = true),
  name text,
  store_name text,
  avatar_url text,
  avatar_position text not null default 'center',
  cover_url text,
  description text,
  institutional text,
  phone text,
  email text,
  location text,
  since_label text,
  verified boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.seller_profile enable row level security;

drop trigger if exists seller_profile_set_updated_at on public.seller_profile;
create trigger seller_profile_set_updated_at
  before update on public.seller_profile
  for each row execute function public.set_updated_at();

drop policy if exists seller_profile_public_select on public.seller_profile;
create policy seller_profile_public_select on public.seller_profile
  for select to anon, authenticated
  using (true);

drop policy if exists seller_profile_admin_write on public.seller_profile;
create policy seller_profile_admin_write on public.seller_profile
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------
-- Armazenamento persistente de imagens
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('loja-imagens', 'loja-imagens', true)
on conflict (id) do nothing;

drop policy if exists loja_imagens_public_select on storage.objects;
create policy loja_imagens_public_select on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'loja-imagens');

drop policy if exists loja_imagens_admin_insert on storage.objects;
create policy loja_imagens_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'loja-imagens' and public.is_admin());

drop policy if exists loja_imagens_admin_update on storage.objects;
create policy loja_imagens_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'loja-imagens' and public.is_admin())
  with check (bucket_id = 'loja-imagens' and public.is_admin());

drop policy if exists loja_imagens_admin_delete on storage.objects;
create policy loja_imagens_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'loja-imagens' and public.is_admin());
