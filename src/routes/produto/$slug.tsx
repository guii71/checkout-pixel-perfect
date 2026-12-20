import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BadgeDollarSign,
  Box,
  Boxes,
  Building2,
  Camera,
  CheckCircle2,
  Flag,
  Grid2X2,
  HandCoins,
  Layers,
  MapPin,
  ShieldCheck,
  Smartphone,
  Star,
  Zap,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Checkout } from '@/components/checkout';
import { formatBRL, type ProductImageRow, type ProductRow } from '@/lib/products';
import {
  cepIsValid,
  normalizeCep,
  useProductActions,
  whatsappLink,
} from '@/lib/product-actions';
import {
  GalleryModal,
  GalleryThumbnails,
  NoticeModal,
  PurchaseBar,
  RecommendationCard,
  StoreFooter,
  StoreHeader,
  type RecommendationItem,
  type StoreImage,
} from '@/components/store/StoreShell';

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

/** Texto neutro usado quando a informação não existe no banco: nunca inventa dado do produto. */
const NEUTRAL = 'Não informado';

/** Campos novos da tabela products (podem não existir nos tipos gerados ainda). */
type OfferFields = {
  whatsapp?: string | null;
  coupon_code?: string | null;
  accepts_offers?: boolean | null;
  accepts_trades?: boolean | null;
  allow_whatsapp?: boolean | null;
};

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

function ProductPage() {
  const { slug } = Route.useParams();
  const [status, setStatus] = useState<Status>('loading');
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [images, setImages] = useState<ProductImageRow[]>([]);
  const [related, setRelated] = useState<RecommendationItem[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [selected, setSelected] = useState(0);
  const [gallery, setGallery] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [fullDescription, setFullDescription] = useState(false);
  const [cep, setCep] = useState('');
  const [attempt, setAttempt] = useState(0);

  const offers = useMemo(() => (product ?? {}) as ProductRow & OfferFields, [product]);
  const { notice, setNotice, copied, share, copyCoupon } = useProductActions(
    product?.id ?? null,
    String(product?.slug ?? slug ?? ''),
  );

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

  // Favorito persistido por produto.
  useEffect(() => {
    if (!product?.id) return;
    try {
      setFavorite(localStorage.getItem(`fav:${product.id}`) === '1');
    } catch {
      setFavorite(false);
    }
  }, [product?.id]);

  function toggleFavorite() {
    if (!product?.id) return;
    setFavorite((prev) => {
      const next = !prev;
      try {
        if (next) localStorage.setItem(`fav:${product.id}`, '1');
        else localStorage.removeItem(`fav:${product.id}`);
      } catch {
        /* storage bloqueado */
      }
      return next;
    });
  }

  useEffect(() => {
    if (product?.title) document.title = `${product.title} | Loja`;
  }, [product]);

  function undocumented(name: string) {
    setNotice(name);
  }

  function openWhatsApp(link: string) {
    window.open(link, '_blank', 'noopener,noreferrer');
  }

  function handleOffer() {
    if (!product) return;
    if (offers.accepts_offers === false) {
      setNotice('Este anúncio não aceita ofertas');
      return;
    }
    openWhatsApp(
      whatsappLink(
        offers.whatsapp ?? null,
        `Olá! Quero fazer uma oferta em "${product.title}" (${location.href})`,
      ) ?? '',
    );
  }

  function handleChat() {
    if (!product) return;
    if (offers.allow_whatsapp === false) {
      setNotice('O anunciante desativou o contato por WhatsApp');
      return;
    }
    const link = whatsappLink(
      offers.whatsapp ?? null,
      `Olá! Tenho interesse em "${product.title}" (${location.href})`,
    );
    if (!link) {
      setNotice('Anunciante sem WhatsApp cadastrado');
      return;
    }
    openWhatsApp(link);
  }

  const ribbon = (
    <div className="demo-ribbon">
      Demonstração independente · sem vínculo com a OLX · sem cobranças
    </div>
  );

  if (status === 'loading') {
    return (
      <>
        {ribbon}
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
        {ribbon}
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
        {ribbon}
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
  const storeImages: StoreImage[] = images.map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt_text,
  }));
  const description = product.description ?? '';
  const isLongDescription = description.length > 420;
  const shownDescription =
    isLongDescription && !fullDescription ? `${description.slice(0, 420)}…` : description;
  const publishedLabel = formatDate(product.published_at);
  const cepValid = cepIsValid(cep);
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
    {
      icon: Grid2X2,
      label: 'Aceita trocas',
      value: offers.accepts_trades ? 'Sim' : 'Não',
    },
    { icon: Boxes, label: 'Estoque', value: `${
