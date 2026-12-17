import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  Boxes,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Grid2X2,
  MessageCircle,
  Percent,
  Share2,
  ShoppingCart,
  X,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Checkout } from '@/components/checkout';
import { formatBRL, type ProductImageRow, type ProductRow } from '@/lib/products';

export const Route = createFileRoute('/produto/$slug')({
  head: () => ({
    meta: [
      { title: 'Produto | Loja' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: ProductPage,
});

// O client do projeto ainda não tem os tipos gerados das tabelas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Status = 'loading' | 'found' | 'notfound' | 'error';

/** Imagem principal primeiro; as demais seguem a ordem cadastrada (position). */
function sortImages(rows: ProductImageRow[]): ProductImageRow[] {
  return [...rows].sort((a, b) => {
    if (Boolean(a.is_main) !== Boolean(b.is_main)) return a.is_main ? -1 : 1;
    return (a.position ?? 0) - (b.position ?? 0);
  });
}

function describe(err: unknown): string {
  if (!err) return 'erro desconhecido';
  if (typeof err === 'string') return err;
  const e = err as { code?: string; message?: string };
  return [e.code, e.message].filter(Boolean).join(' — ') || 'erro desconhecido';
}

const FOOTER_LINKS = [
  'Ajuda',
  'Dicas de segurança',
  'Termos de uso',
  'Política de privacidade',
  'Propriedade intelectual',
  'Mapa do site',
];

function StoreHeader({ onShare }: { onShare?: () => void }) {
  return (
    <header className="site-header">
      <a className="reference-brand" href="/" aria-label="Início da loja">
        <span>o</span>
        <span>l</span>
        <span>x</span>
      </a>
      <span className="header-caption">Loja</span>
      <div className="header-actions">
        {onShare && (
          <button aria-label="Compartilhar produto" onClick={onShare}>
            <Share2 />
          </button>
        )}
      </div>
    </header>
  );
}

function StoreFooter() {
  return (
    <footer className="site-footer">
      {FOOTER_LINKS.map((text) => (
        <span key={text} style={{ fontSize: 14, fontWeight: 600 }}>
          {text}
        </span>
      ))}
      <hr />
      <p>
        Reprodução demonstrativa da referência enviada.
        <br />
        Não é o site oficial da OLX e não oferece sua garantia.
      </p>
    </footer>
  );
}

function ProductPage() {
  const { slug } = Route.useParams();
  const [status, setStatus] = useState<Status>('loading');
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [images, setImages] = useState<ProductImageRow[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [selected, setSelected] = useState(0);
  const [gallery, setGallery] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [fullDescription, setFullDescription] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setProduct(null);
    setImages([]);
    setSelected(0);
    setFullDescription(false);

    (async () => {
      const cleanSlug = (slug ?? '').trim();
      if (!cleanSlug) {
        if (active) setStatus('notfound');
        return;
      }
      try {
        // Somente produtos publicados (active = true) são exibidos publicamente.
        const { data, error } = await db
          .from('products')
          .select('*')
          .eq('slug', cleanSlug)
          .eq('active', true)
          .maybeSingle();
        if (!active) return;
        if (error) {
          setErrorMessage(`Não foi possível carregar o produto: ${describe(error)}`);
          setStatus('error');
          return;
        }
        if (!data) {
          setStatus('notfound');
          return;
        }
        const row = data as ProductRow;

        const { data: imageRows, error: imageError } = await db
          .from('product_images')
          .select('*')
          .eq('product_id', row.id)
          .order('position', { ascending: true });
        if (!active) return;
        if (imageError) {
          setErrorMessage(`Não foi possível carregar as imagens: ${describe(imageError)}`);
          setStatus('error');
          return;
        }

        setProduct(row);
        setImages(sortImages((imageRows ?? []) as ProductImageRow[]));
        setSelected(0);
        setStatus('found');
      } catch (err) {
        if (!active) return;
        setErrorMessage(`Não foi possível carregar o produto: ${describe(err)}`);
        setStatus('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [slug, attempt]);

  useEffect(() => {
    if (product?.title) document.title = `${product.title} | Loja`;
  }, [product]);

  async function share() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setNotice('Link do produto copiado');
    } catch {
      setNotice('Compartilhar — cópia indisponível neste navegador');
    }
  }

  if (status === 'loading') {
    return (
      <>
        <StoreHeader />
        <main className="listing">
          <div className="product-main">
            <p className="muted" style={{ padding: '40px 16px' }}>
              Carregando produto…
            </p>
          </div>
        </main>
      </>
    );
  }

  if (status === 'notfound') {
    return (
      <>
        <StoreHeader />
        <main className="listing">
          <div className="product-main">
            <section className="product-info" style={{ padding: '40px 16px' }}>
              <h1>Produto não encontrado</h1>
              <p className="muted" style={{ margin: '12px 0 24px' }}>
                Este link não corresponde a nenhum produto publicado. O produto pode ter sido
                despublicado ou o endereço pode estar incorreto.
              </p>
              <a className="primary" href="/">
                Voltar para a loja
              </a>
            </section>
          </div>
        </main>
        <StoreFooter />
      </>
    );
  }

  if (status === 'error' || !product) {
    return (
      <>
        <StoreHeader />
        <main className="listing">
          <div className="product-main">
            <section className="product-info" style={{ padding: '40px 16px' }}>
              <h1>Não foi possível carregar o produto</h1>
              <p className="muted" style={{ margin: '12px 0 24px' }}>
                {errorMessage || 'Erro desconhecido.'}
              </p>
              <button className="primary" onClick={() => setAttempt((value) => value + 1)}>
                Tentar novamente
              </button>
            </section>
          </div>
        </main>
        <StoreFooter />
      </>
    );
  }

  const priceCents = product.price_cents ?? 0;
  const promoCents = product.promo_price_cents;
  const hasPromo = promoCents != null && promoCents > 0 && promoCents < priceCents;
  const finalCents = hasPromo ? promoCents : priceCents;
  const discount = product.discount_percent ?? 0;
  const tags = product.tags ?? [];
  const stock = product.stock ?? 0;
  const available = product.available !== false && stock > 0;
  const current = images[selected] ?? images[0] ?? null;
  const description = product.description ?? '';
  const isLongDescription = description.length > 420;
  const shownDescription =
    isLongDescription && !fullDescription ? `${description.slice(0, 420)}…` : description;

  const details: { icon: typeof Grid2X2; label: string; value: string }[] = [
    { icon: Grid2X2, label: 'Categoria', value: product.category || 'Não informada' },
    { icon: Boxes, label: 'Estoque', value: `${stock} unidade${stock === 1 ? '' : 's'}` },
    {
      icon: CheckCircle2,
      label: 'Disponibilidade',
      value: available ? 'Disponível' : 'Indisponível',
    },
    { icon: Percent, label: 'Desconto', value: `${discount}%` },
  ];

  function previousImage() {
    setSelected((value) => (value === 0 ? images.length - 1 : value - 1));
  }

  function nextImage() {
    setSelected((value) => (value === images.length - 1 ? 0 : value + 1));
  }

  return (
    <>
      <StoreHeader onShare={share} />
      <main className="listing">
        <div className="product-main">
          <button
            className="product-photo"
            aria-label="Abrir galeria do produto"
            onClick={() => current && setGallery(true)}
          >
            {current ? (
              <img
                src={current.url}
                alt={current.alt_text || product.title}
                fetchPriority="high"
              />
            ) : (
              <span style={{ color: 'var(--muted-foreground)', fontSize: 14 }}>
                Este produto ainda não tem imagens cadastradas.
              </span>
            )}
            {images.length > 0 && (
              <span className="photo-count">
                <Camera size={14} /> {selected + 1}/{images.length}
              </span>
            )}
          </button>

          {images.length > 1 && (
            <div
              style={{
                display: 'flex',
                gap: 8,
                overflowX: 'auto',
                padding: '12px 0 4px',
              }}
            >
              {images.map((image, index) => (
                <button
                  key={image.id}
                  aria-label={`Ver imagem ${index + 1} de ${images.length}`}
                  aria-pressed={index === selected}
                  onClick={() => setSelected(index)}
                  style={{
                    padding: 0,
                    width: 72,
                    height: 72,
                    flex: '0 0 auto',
                    borderRadius: 8,
                    overflow: 'hidden',
                    background: 'var(--muted)',
                    border:
                      index === selected
                        ? '2px solid var(--primary)'
                        : '1px solid var(--border)',
                  }}
                >
                  <img
                    src={image.url}
                    alt={image.alt_text || `${product.title} — imagem ${index + 1}`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </button>
              ))}
            </div>
          )}

          <section className="product-info">
            <h1>{product.title}</h1>
            {product.subtitle && (
              <p className="muted" style={{ marginTop: 6 }}>
                {product.subtitle}
              </p>
            )}
            {tags.length > 0 && (
              <div className="tags">
                {tags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
            )}
            <div className="price-block" style={{ marginTop: tags.length > 0 ? 0 : 20 }}>
              {hasPromo && <s>{formatBRL(priceCents)}</s>}
              <div className="main-price">{formatBRL(finalCents)}</div>
              {discount > 0 && (
                <p className="installment">
                  <span className="green-tag">{discount}% de desconto</span>
                </p>
              )}
            </div>

            <section className="description">
              <h2>Descrição</h2>
              {description ? (
                <>
                  <p>{shownDescription}</p>
                  {isLongDescription && (
                    <button
                      className="text-link"
                      aria-expanded={fullDescription}
                      onClick={() => setFullDescription(!fullDescription)}
                    >
                      {fullDescription ? 'Ver menos' : 'Ver descrição completa'}
                    </button>
                  )}
                </>
              ) : (
                <p className="muted">Este produto ainda não tem descrição.</p>
              )}
            </section>
          </section>
        </div>

        <div className="product-secondary">
          <div className="advertisement">publicidade</div>
          <section className="details section-space">
            <h2>Detalhes</h2>
            <div className="details-grid">
              {details.map(({ icon: Icon, label, value }) => (
                <div className="detail bordered" key={label}>
                  <Icon size={23} />
                  <small>{label}</small>
                  <b>{value}</b>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <StoreFooter />

      <div className="purchase-bar">
        <div className="desktop-price">
          <small>{product.title}</small>
          <b>{formatBRL(finalCents)}</b>
        </div>
        <button className="primary" disabled={!available} onClick={() => setCheckout(true)}>
          <ShoppingCart />
          {available ? 'Comprar' : 'Indisponível'}
        </button>
        <button className="outline" onClick={() => setNotice('Chat')}>
          <MessageCircle />
          Chat
        </button>
      </div>

      {checkout && <Checkout onClose={() => setCheckout(false)} image={current?.url ?? ''} />}

      {notice && (
        <div className="modal-backdrop" onClick={() => setNotice('')}>
          <section
            className="notice-modal"
            role="dialog"
            aria-modal="true"
            aria-label={notice}
            onClick={(e) => e.stopPropagation()}
          >
            <button className="close" aria-label="Fechar aviso" onClick={() => setNotice('')}>
              <X />
            </button>
            <h2>{notice}</h2>
            <p>
              {notice.includes('copiado') || copied
                ? 'O link deste produto foi copiado para a área de transferência.'
                : 'Esta opção aparece na referência, mas seu funcionamento não foi demonstrado. Nenhuma operação foi realizada.'}
            </p>
            <button className="primary full" onClick={() => setNotice('')}>
              Entendi
            </button>
          </section>
        </div>
      )}

      {gallery && current && (
        <div className="gallery" role="dialog" aria-modal="true" aria-label="Galeria do produto">
          <button className="close" aria-label="Fechar galeria" onClick={() => setGallery(false)}>
            <X />
          </button>
          <img src={current.url} alt={current.alt_text || product.title} />
          <p>
            Foto {selected + 1} de {images.length}
          </p>
          {images.length > 1 && (
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="outline small" aria-label="Imagem anterior" onClick={previousImage}>
                <ChevronLeft />
                Anterior
              </button>
              <button className="outline small" aria-label="Próxima imagem" onClick={nextImage}>
                Próxima
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
