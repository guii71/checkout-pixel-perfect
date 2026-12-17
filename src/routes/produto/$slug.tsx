import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  Award,
  BadgeDollarSign,
  Box,
  Boxes,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Grid2X2,
  HandCoins,
  Heart,
  Layers,
  MapPin,
  MessageCircle,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Star,
  X,
  Zap,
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

type RelatedProduct = {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  image: string | null;
};

/** Texto neutro usado quando a informação não existe no banco: nunca inventa dado do produto. */
const NEUTRAL = 'Não informado';

const FOOTER_LINKS = [
  'Ajuda',
  'Dicas de segurança',
  'Termos de uso',
  'Política de privacidade',
  'Propriedade intelectual',
  'Mapa do site',
  'Trabalhe conosco',
  'Grupo OLX',
  'ZAP imóveis',
  'Viva Real',
];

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

function finalPrice(row: ProductRow): number {
  const price = row.price_cents ?? 0;
  const promo = row.promo_price_cents;
  return promo != null && promo > 0 && promo < price ? promo : price;
}

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function StoreHeader({
  onShare,
  favorite,
  onToggleFavorite,
}: {
  onShare?: () => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  return (
    <header className="site-header">
      <a className="reference-brand" href="/" aria-label="Início da loja">
        <span>o</span>
        <span>l</span>
        <span>x</span>
      </a>
      <span className="header-caption">Loja</span>
      <div className="header-actions">
        {onToggleFavorite && (
          <button
            aria-label={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
            aria-pressed={Boolean(favorite)}
            onClick={onToggleFavorite}
          >
            <Heart fill={favorite ? 'currentColor' : 'none'} />
          </button>
        )}
        {onShare && (
          <button aria-label="Compartilhar produto" onClick={onShare}>
            <Share2 />
          </button>
        )}
      </div>
    </header>
  );
}

function StoreFooter({ onLink }: { onLink: (text: string) => void }) {
  return (
    <footer className="site-footer">
      {FOOTER_LINKS.map((text) => (
        <button key={text} onClick={() => onLink(text)}>
          {text}
        </button>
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

function RecommendationCard({ item }: { item: RelatedProduct }) {
  return (
    <a
      className="recommendation"
      href={`/produto/${item.slug}`}
      style={{ textDecoration: 'none', color: 'inherit' }}
    >
      <div className="recommendation-image">
        {item.image ? (
          <img
            src={item.image}
            alt={item.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <Smartphone size={83} />
        )}
        <Heart size={20} />
      </div>
      <h3>{item.title}</h3>
      <h3>{formatBRL(item.priceCents)}</h3>
    </a>
  );
}

function ProductPage() {
  const { slug } = Route.useParams();
  const [status, setStatus] = useState<Status>('loading');
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [images, setImages] = useState<ProductImageRow[]>([]);
  const [related, setRelated] = useState<RelatedProduct[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [selected, setSelected] = useState(0);
  const [gallery, setGallery] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [fullDescription, setFullDescription] = useState(false);
  const [cep, setCep] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setProduct(null);
    setImages([]);
    setRelated([]);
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

        // Anúncios relacionados: demais produtos publicados do próprio banco.
        // Falha aqui não pode derrubar a página do produto.
        try {
          const { data: relatedRows } = await db
            .from('products')
            .select('*')
            .eq('active', true)
            .neq('id', row.id)
            .order('display_order', { ascending: true })
            .order('created_at', { ascending: false })
            .limit(8);
          if (!active) return;
          const list = (relatedRows ?? []) as ProductRow[];
          const ids = list.map((item) => item.id).filter(Boolean);
          const firstImage = new Map<string, string>();
          if (ids.length > 0) {
            const { data: relatedImages } = await db
              .from('product_images')
              .select('*')
              .in('product_id', ids)
              .order('position', { ascending: true });
            if (!active) return;
            for (const image of sortImages((relatedImages ?? []) as ProductImageRow[])) {
              if (!firstImage.has(image.product_id)) firstImage.set(image.product_id, image.url);
            }
          }
          setRelated(
            list
              .filter((item) => String(item.slug ?? '').trim())
              .map((item) => ({
                id: item.id,
                title: item.title,
                slug: String(item.slug).trim(),
                priceCents: finalPrice(item),
                image: firstImage.get(item.id) ?? null,
              })),
          );
        } catch {
          if (active) setRelated([]);
        }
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

  function undocumented(name: string) {
    setNotice(name);
  }

  if (status === 'loading') {
    return (
      <>
        <div className="demo-ribbon">
          Demonstração independente · sem vínculo com a OLX · sem cobranças
        </div>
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
        <div className="demo-ribbon">
          Demonstração independente · sem vínculo com a OLX · sem cobranças
        </div>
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
        <StoreFooter onLink={undocumented} />
      </>
    );
  }

  if (status === 'error' || !product) {
    return (
      <>
        <div className="demo-ribbon">
          Demonstração independente · sem vínculo com a OLX · sem cobranças
        </div>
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
        <StoreFooter onLink={undocumented} />
      </>
    );
  }

  const priceCents = product.price_cents ?? 0;
  const promoCents = product.promo_price_cents;
  const hasPromo = promoCents != null && promoCents > 0 && promoCents < priceCents;
  const finalCents = finalPrice(product);
  const discount = product.discount_percent ?? 0;
  const tags = product.tags ?? [];
  const stock = product.stock ?? 0;
  const available = product.available !== false && stock > 0;
  const current = images[selected] ?? images[0] ?? null;
  const description = product.description ?? '';
  const isLongDescription = description.length > 420;
  const shownDescription =
    isLongDescription && !fullDescription ? `${description.slice(0, 420)}…` : description;
  const publishedLabel = formatDate(product.published_at);
  const cleanCep = cep.replace(/\D/g, '');
  const alsoInterested = related.slice(0, 4);
  const moreSeen = related.slice(4, 8);

  // Mesmos rótulos da página original. Onde o banco não tem a informação, entra um
  // texto neutro em vez de um valor inventado.
  const details: { icon: typeof Grid2X2; label: string; value: string }[] = [
    { icon: Grid2X2, label: 'Categoria', value: product.category || 'Não informada' },
    { icon: Award, label: 'Marca', value: NEUTRAL },
    { icon: Layers, label: 'Modelo', value: NEUTRAL },
    { icon: Star, label: 'Condição', value: NEUTRAL },
    { icon: Box, label: 'Memória interna', value: NEUTRAL },
    { icon: Smartphone, label: 'Cor', value: NEUTRAL },
    { icon: Zap, label: 'Saúde da bateria', value: NEUTRAL },
    { icon: Grid2X2, label: 'Aceita trocas', value: NEUTRAL },
    { icon: Boxes, label: 'Estoque', value: `${stock} unidade${stock === 1 ? '' : 's'}` },
    {
      icon: CheckCircle2,
      label: 'Disponibilidade',
      value: available ? 'Disponível' : 'Indisponível',
    },
  ];

  function previousImage() {
    setSelected((value) => (value === 0 ? images.length - 1 : value - 1));
  }

  function nextImage() {
    setSelected((value) => (value === images.length - 1 ? 0 : value + 1));
  }

  return (
    <>
      <div className="demo-ribbon">
        Demonstração independente · sem vínculo com a OLX · sem cobranças
      </div>
      <StoreHeader onShare={share} favorite={favorite} onToggleFavorite={() => setFavorite(!favorite)} />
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
            <span className="guarantee">
              <ShieldCheck size={16} /> Garantia da OLX <small>referência</small>
            </span>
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
            <div className="price-block">
              {hasPromo && <s>{formatBRL(priceCents)}</s>}
              <div className="main-price">{formatBRL(finalCents)}</div>
              <div className="payment-brands">
                <span className="pix-brand">❖</span>
                <span className="nu-brand">nu</span>
                <span className="visa-brand">VISA</span>
                <span className="master-brand">●●</span>
                <span className="elo-brand">elo</span>
                <span className="hiper-brand">Hipercard</span>
                <span className="amex-brand">AMEX</span>
              </div>
              {discount > 0 && (
                <p className="installment">
                  <span className="green-tag">{discount}% de desconto</span>
                </p>
              )}
              <p className="installment">Parcelamento disponível na etapa de compra.</p>
              <button
                className="text-link underline"
                onClick={() => undocumented('Mais opções de parcelamento')}
              >
                Mais opções de parcelamento
              </button>
            </div>

            <button className="action-row" onClick={() => undocumented('Fazer oferta')}>
              <HandCoins />
              Fazer oferta
            </button>
            <button className="action-row" onClick={() => undocumented('Simular empréstimo')}>
              <BadgeDollarSign />
              Simular empréstimo
            </button>

            <div className="shipping-calc">
              <div>
                <b>Calcule o frete</b>
                <button className="text-link" onClick={() => undocumented('Não sei meu CEP')}>
                  Não sei meu CEP
                </button>
              </div>
              <input
                aria-label="CEP para calcular frete"
                inputMode="numeric"
                placeholder="Digite o CEP para ver o frete"
                value={cep}
                maxLength={9}
                onChange={(e) =>
                  setCep(
                    e.target.value
                      .replace(/\D/g, '')
                      .slice(0, 8)
                      .replace(/(\d{5})(\d)/, '$1-$2'),
                  )
                }
              />
              {cleanCep.length === 8 && (
                <small className="muted">Consulte as opções na etapa de compra.</small>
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

            <section className="consortium bordered">
              <div className="phone-illustration">
                <Smartphone size={58} />
                <span>
                  <CheckCircle2 size={26} />
                </span>
              </div>
              <div className="section-heading">
                <h2>Consórcio fácil e sem burocracia!</h2>
                <span className="new-tag">Novidade</span>
              </div>
              <p>
                Com o consórcio inteligente, você encontra a parcela ideal para garantir seu novo
                produto no prazo que cabe no seu bolso! Simule agora e planeje a sua próxima compra!
              </p>
              <button className="outline small" onClick={() => undocumented('Simular consórcio agora!')}>
                Simular consórcio agora!
              </button>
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

          <section className="location section-space">
            <h2>Localização</h2>
            <div>
              <Building2 size={48} />
              <p>
                <b>Não informada</b>
                <br />
                <span className="muted">A localização do anunciante não está cadastrada.</span>
              </p>
            </div>
          </section>

          {alsoInterested.length > 0 && (
            <section className="recommendations section-space">
              <h2>Também podem te interessar</h2>
              <div className="recommendation-track">
                {alsoInterested.map((item) => (
                  <RecommendationCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}

          {moreSeen.length > 0 && (
            <section className="section-space">
              <h2>
                Mais vistos na sua região em {product.category || 'produtos'}
              </h2>
              <div className="recommendation-track">
                {moreSeen.map((item) => (
                  <RecommendationCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}

          <section className="seller section-space">
            <h2>Sobre o anunciante</h2>
            <div className="bordered seller-card">
              <div className="seller-person">
                <div className="avatar" aria-hidden="true">
                  <Building2 size={20} />
                </div>
                <div>
                  <small>Loja</small>
                  <h2>Anunciante</h2>
                  <small>Informações do perfil não cadastradas</small>
                </div>
              </div>
              <p className="icon-line">
                <MapPin size={18} /> Localização não informada
              </p>
              <button
                className="outline full"
                onClick={() => undocumented('Acessar perfil do anunciante')}
              >
                Acessar perfil do anunciante
              </button>
              <hr />
              <h3>Histórico de vendas</h3>
              <small className="muted">Informações de vendas não disponíveis.</small>
              <hr />
              <h3>Informações verificadas</h3>
              <small className="muted">Nenhuma informação verificada cadastrada.</small>
            </div>
          </section>

          <section className="safety section-space">
            <h2>Dicas de segurança</h2>
            <div className="bordered">
              Não faça pagamentos antes de verificar o que está sendo anunciado.
            </div>
            <button className="outline full" onClick={() => undocumented('Avalie sua experiência')}>
              <Star size={17} /> Avalie sua experiência
            </button>
            <button className="action-row" onClick={() => undocumented('Denunciar anúncio')}>
              <Flag />
              Denunciar anúncio
            </button>
            {publishedLabel && <small className="muted">Publicado em {publishedLabel}</small>}
          </section>
        </div>
      </main>

      <StoreFooter onLink={undocumented} />

      <div className="purchase-bar">
        <div className="desktop-price">
          <small>{product.title}</small>
          <b>{formatBRL(finalCents)}</b>
        </div>
        <button className="primary" disabled={!available} onClick={() => setCheckout(true)}>
          <ShoppingCart />
          {available ? 'Comprar' : 'Indisponível'}
        </button>
        <button className="outline" onClick={() => undocumented('Chat')}>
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
