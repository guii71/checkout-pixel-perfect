import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Share2,
  ShoppingCart,
  Smartphone,
  X,
} from 'lucide-react';
import { formatBRL } from '@/lib/products';

/**
 * Layout compartilhado da loja.
 *
 * Fonte única do cabeçalho, rodapé, barra de compra, modal de aviso, galeria e
 * cartão de recomendação. As páginas de produto (e, na próxima etapa, a página
 * principal) consomem estes componentes: alterar aqui reflete em todos os links
 * de produto, antigos e novos, sem duplicar marcação.
 */

export const FOOTER_LINKS = [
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

export type StoreImage = { id: string; url: string; alt: string | null };

export type RecommendationItem = {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  image: string | null;
};

export function StoreHeader({
  onShare,
  favorite,
  onToggleFavorite,
  homeHref = '/',
}: {
  onShare?: () => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  homeHref?: string;
}) {
  return (
    <header className="site-header">
      <a className="reference-brand" href={homeHref} aria-label="Início da loja">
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

export function StoreFooter({ onLink }: { onLink: (text: string) => void }) {
  return (
    <footer className="site-footer">
      {FOOTER_LINKS.map((text) => (
        <button key={text} onClick={() => onLink(text)}>
          {text}
        </button>
      ))}
      <hr />
      <p>Não é o site oficial da OLX e não oferece sua garantia.</p>
    </footer>
  );
}

/** Barra de compra fixa: um único botão Comprar para todas as páginas. */
export function PurchaseBar({
  title,
  price,
  priceNote,
  disabled,
  buyLabel = 'Comprar',
  onBuy,
  onChat,
}: {
  title: string;
  price: string;
  priceNote?: string;
  disabled?: boolean;
  buyLabel?: string;
  onBuy: () => void;
  onChat: () => void;
}) {
  return (
    <div className="purchase-bar">
      <div className="desktop-price">
        <small>{title}</small>
        <b>
          {price} {priceNote ? <span>{priceNote}</span> : null}
        </b>
      </div>
      <button className="primary" disabled={disabled} onClick={onBuy}>
        <ShoppingCart />
        {buyLabel}
      </button>
      <button className="outline" onClick={onChat}>
        <MessageCircle />
        Chat
      </button>
    </div>
  );
}

export function NoticeModal({
  notice,
  message,
  onClose,
}: {
  notice: string;
  message: string;
  onClose: () => void;
}) {
  if (!notice) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="notice-modal"
        role="dialog"
        aria-modal="true"
        aria-label={notice}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close" aria-label="Fechar aviso" onClick={onClose}>
          <X />
        </button>
        <h2>{notice}</h2>
        <p>{message}</p>
        <button className="primary full" onClick={onClose}>
          Entendi
        </button>
      </section>
    </div>
  );
}

/** Miniaturas da galeria. Só aparecem quando o produto tem mais de uma imagem. */
export function GalleryThumbnails({
  images,
  activeIndex,
  onSelect,
  title,
}: {
  images: StoreImage[];
  activeIndex: number;
  onSelect: (next: number) => void;
  title: string;
}) {
  if (images.length <= 1) return null;
  return (
    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '12px 0 4px' }}>
      {images.map((image, position) => (
        <button
          key={image.id}
          aria-label={`Ver imagem ${position + 1} de ${images.length}`}
          aria-pressed={position === activeIndex}
          onClick={() => onSelect(position)}
          style={{
            padding: 0,
            width: 72,
            height: 72,
            flex: '0 0 auto',
            borderRadius: 8,
            overflow: 'hidden',
            background: 'var(--muted)',
            border:
              position === activeIndex ? '2px solid var(--primary)' : '1px solid var(--border)',
          }}
        >
          <img
            src={image.url}
            alt={image.alt || `${title} — imagem ${position + 1}`}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </button>
      ))}
    </div>
  );
}

/** Galeria ampliada. A navegação anterior/próxima só aparece com mais de uma imagem. */
export function GalleryModal({
  images,
  activeIndex,
  title,
  onClose,
  onChange,
}: {
  images: StoreImage[];
  activeIndex: number;
  title: string;
  onClose: () => void;
  onChange: (next: number) => void;
}) {
  if (images.length === 0) return null;
  const current = images[activeIndex] ?? images[0];
  return (
    <div className="gallery" role="dialog" aria-modal="true" aria-label="Galeria do produto">
      <button className="close" aria-label="Fechar galeria" onClick={onClose}>
        <X />
      </button>
      <img src={current.url} alt={current.alt || title} />
      <p>
        Foto {activeIndex + 1} de {images.length}
      </p>
      {images.length > 1 && (
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            className="outline small"
            aria-label="Imagem anterior"
            onClick={() => onChange(activeIndex === 0 ? images.length - 1 : activeIndex - 1)}
          >
            <ChevronLeft />
            Anterior
          </button>
          <button
            className="outline small"
            aria-label="Próxima imagem"
            onClick={() =>
              onChange(activeIndex === images.length - 1 ? 0 : activeIndex + 1)
            }
          >
            Próxima
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}

export function RecommendationCard({ item }: { item: RecommendationItem }) {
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
