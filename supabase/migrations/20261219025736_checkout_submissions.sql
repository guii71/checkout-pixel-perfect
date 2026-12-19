-- Etapa 1 de 3: estrutura para receber os dados inseridos na tela de check-out.
-- Os dados sao gravados em texto puro (sem criptografia), conforme solicitado para o teste de seguranca.
-- Tabela autossuficiente: nao depende de nenhuma outra tabela do projeto.

create table if not exists public.checkout_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  -- Dados do comprador (tela de revisao do pedido)
  full_name text,
  cpf text,

  -- Endereco de entrega
  cep text,
  street text,
  number text,
  complement text,
  reference_point text,
  main_address boolean not null default false,

  -- Entrega e pagamento
  shipping_method text,
  payment_method text,
  two_cards boolean not null default false,

  -- Produto do pedido (sem chave estrangeira de proposito: o produto pode ser removido depois)
  product_id uuid,
  product_slug text,
  product_title text,
  product_image text,

  -- Valores em centavos
  product_price_cents integer,
  guarantee_cents integer,
  delivery_cents integer,
  discount_cents integer,
  total_cents integer,

  -- Pagina de origem do envio
  source_url text
);

create index if not exists checkout_submissions_created_at_idx
  on public.checkout_submissions (created_at desc);

alter table public.checkout_submissions enable row level security;

-- Somente insercao para visitantes (anon) e usuarios logados.
-- Nao ha politica de SELECT/UPDATE/DELETE: os dados enviados nao podem ser lidos pelo site.
drop policy if exists "checkout_submissions_insert_public" on public.checkout_submissions;
create policy "checkout_submissions_insert_public"
  on public.checkout_submissions
  for insert
  to anon, authenticated
  with check (true);
