-- Leitura pública (visitantes não autenticados) de produtos publicados e de suas imagens.
-- Corrige o erro 42501 (permission denied for table products) na página /produto/:slug.
-- Não concede INSERT, UPDATE nem DELETE para anon. Mantém o RLS ativado.

-- 1) GRANT: sem privilégio de SELECT para anon, o PostgREST responde 42501
--    antes mesmo de avaliar as políticas RLS.
grant usage on schema public to anon;
grant select on table public.products to anon;
grant select on table public.product_images to anon;

-- 2) RLS: continua obrigatório; a leitura pública fica limitada a produtos ativos
--    e às imagens vinculadas a eles.
alter table public.products enable row level security;
alter table public.product_images enable row level security;

-- 3) Políticas de leitura para anon (idempotentes: não tocam em políticas existentes
--    nem nas políticas administrativas de INSERT/UPDATE/DELETE).
drop policy if exists "anon_le_produtos_publicados" on public.products;
create policy "anon_le_produtos_publicados"
  on public.products
  for select
  to anon
  using (active = true);

drop policy if exists "anon_le_imagens_de_produtos_publicados" on public.product_images;
create policy "anon_le_imagens_de_produtos_publicados"
  on public.product_images
  for select
  to anon
  using (
    exists (
      select 1
      from public.products p
      where p.id = product_images.product_id
        and p.active = true
    )
  );
