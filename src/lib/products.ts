// Tipos e conversores do cadastro de produtos do painel administrativo.

export type ProductRow = {
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  price_cents: number;
  promo_price_cents: number | null;
  discount_percent: number;
  category: string | null;
  tags: string[] | null;
  stock: number;
  available: boolean;
  active: boolean;
  display_order: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  slug?: string | null;
};

export type ProductForm = {
  title: string;
  subtitle: string;
  description: string;
  price: string;
  promoPrice: string;
  discountPercent: string;
  category: string;
  tags: string;
  stock: string;
  displayOrder: string;
  available: boolean;
  active: boolean;
  slug: string;
};

export const emptyForm: ProductForm = {
  title: '',
  subtitle: '',
  description: '',
  price: '',
  promoPrice: '',
  discountPercent: '0',
  category: '',
  tags: '',
  stock: '0',
  displayOrder: '0',
  available: true,
  active: false,
  slug: '',
};

export function productToForm(product: ProductRow): ProductForm {
  return {
    title: product.title ?? '',
    subtitle: product.subtitle ?? '',
    description: product.description ?? '',
    price: (product.price_cents / 100).toFixed(2),
    promoPrice: product.promo_price_cents == null ? '' : (product.promo_price_cents / 100).toFixed(2),
    discountPercent: String(product.discount_percent ?? 0),
    category: product.category ?? '',
    tags: (product.tags ?? []).join(', '),
    stock: String(product.stock ?? 0),
    displayOrder: String(product.display_order ?? 0),
    available: product.available ?? true,
    active: product.active ?? false,
    slug: product.slug ?? '',
  };
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function productPath(slug: string): string {
  return `/produto/${slug}`;
}

/** Gera um slug livre a partir da lista de slugs já usados. */
export function nextUniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(Array.from(taken, (value) => String(value ?? '').toLowerCase()));
  const clean = slugify(base);
  if (!clean) return '';
  if (!used.has(clean)) return clean;
  for (let suffix = 2; suffix <= 500; suffix += 1) {
    const candidate = `${clean}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${clean}-${Date.now().toString(36)}`;
}

export function formatBRL(cents: number): string {
  return ((cents || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function toCents(value: string): number | null {
  const clean = value.trim().replace(',', '.');
  if (!clean) return null;
  const parsed = Number(clean);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

export type ProductImageRow = {
  id: string;
  product_id: string;
  url: string;
  alt_text: string | null;
  position: number;
  is_main: boolean;
  created_at: string;
};

export type ProductPayload = Record<string, unknown>;

export function formToPayload(
  form: ProductForm,
  publishedAt: string | null,
): { error: string } | { payload: ProductPayload } {
  const title = form.title.trim();
  if (!title) return { error: 'Informe o nome do produto.' };

  const priceCents = toCents(form.price);
  if (priceCents === null) return { error: 'Informe um preço original válido.' };

  const promoCents = form.promoPrice.trim() === '' ? null : toCents(form.promoPrice);
  if (form.promoPrice.trim() !== '' && promoCents === null) {
    return { error: 'Preço promocional inválido.' };
  }

  const discount =
    form.discountPercent.trim() === '' ? 0 : Number(form.discountPercent.trim().replace(',', '.'));
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    return { error: 'O percentual de desconto deve estar entre 0 e 100.' };
  }

  const stock = form.stock.trim() === '' ? 0 : Number(form.stock.trim());
  if (!Number.isInteger(stock) || stock < 0) {
    return { error: 'O estoque deve ser um número inteiro não negativo.' };
  }

  const order = form.displayOrder.trim() === '' ? 0 : Number(form.displayOrder.trim());

  return {
    payload: {
      title,
      subtitle: form.subtitle.trim() || null,
      description: form.description.trim() || null,
      price_cents: priceCents,
      promo_price_cents: promoCents,
      discount_percent: Math.round(discount),
      category: form.category.trim() || null,
      tags: form.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      stock,
      available: form.available,
      active: form.active,
      display_order: Number.isFinite(order) ? Math.round(order) : 0,
      published_at: form.active ? (publishedAt ?? new Date().toISOString()) : null,
      slug: form.slug.trim() || null,
    },
  };
}
