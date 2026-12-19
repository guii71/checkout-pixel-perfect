import { CreditCard, MapPin, Package, Truck, UserRound } from 'lucide-react';
import { formatCents } from '@/lib/checkout-mock';
import type { CheckoutAddress, CheckoutCustomer, Order } from '@/lib/checkout-types';

/** Moldura da foto do produto: usa o fundo neutro do site quando não há imagem. */
const imageBox: React.CSSProperties = {
  width: 72,
  height: 72,
  borderRadius: 8,
  background: 'var(--muted)',
  display: 'grid',
  placeItems: 'center',
  overflow: 'hidden',
  flex: '0 0 auto',
};

/**
 * Resumo do pedido: produto, anunciante, entrega, pagamento e valores.
 * Pensado para a coluna lateral do checkout (aside do CheckoutLayout).
 */
export function OrderSummary({ order }: { order: Order }) {
  const { item, shipping, payment, totals } = order;
  const deliveryLabel =
    totals.deliveryCents === 0 ? 'Sem custo' : formatCents(totals.deliveryCents);

  return (
    <section className="ck-card" aria-label="Resumo do pedido">
      <h2 className="ck-section-title">Resumo do pedido</h2>

      <div className="ck-row">
        <span style={imageBox}>
          {item.image ? (
            <img
              src={item.image}
              alt={item.imageAlt}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <Package size={28} aria-hidden="true" />
          )}
        </span>
        <div>
          <p style={{ fontWeight: 600 }}>{item.title}</p>
          {item.subtitle && (
            <p className="ck-muted" style={{ fontSize: 13 }}>
              {item.subtitle}
            </p>
          )}
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {item.quantity} unidade{item.quantity === 1 ? '' : 's'} · {item.sellerName}
          </p>
          {item.sellerLocation && (
            <p
              className="ck-muted"
              style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}
            >
              <MapPin size={13} aria-hidden="true" /> {item.sellerLocation}
            </p>
          )}
        </div>
      </div>

      <hr className="ck-divider" />

      <div className="ck-row">
        <Truck size={20} aria-hidden="true" />
        <div>
          <p style={{ fontWeight: 600 }}>{shipping.label}</p>
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {shipping.eta}
          </p>
        </div>
      </div>

      <div className="ck-row" style={{ marginTop: 14 }}>
        <CreditCard size={20} aria-hidden="true" />
        <div>
          <p style={{ fontWeight: 600 }}>{payment.label}</p>
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {payment.description}
          </p>
        </div>
      </div>

      <hr className="ck-divider" />

      <div className="ck-price-rows">
        <p>
          <span>Valor do produto</span>
          <b>{formatCents(totals.productCents)}</b>
        </p>
        <p>
          <span>Garantia</span>
          <b>{formatCents(totals.guaranteeCents)}</b>
        </p>
        <p>
          <span>{shipping.label}</span>
          <b>{deliveryLabel}</b>
        </p>
        {totals.discountCents > 0 && (
          <p className="discount">
            <span>Descontos</span>
            <b>-{formatCents(totals.discountCents)}</b>
          </p>
        )}
        <p className="total">
          <b>Total a pagar</b>
          <b>{formatCents(totals.totalCents)}</b>
        </p>
      </div>

      {totals.savingsCents > 0 && (
        <p style={{ marginTop: 14 }}>
          <span className="ck-tag success">
            Você economizou {formatCents(totals.savingsCents)}
          </span>
        </p>
      )}

      <p className="ck-muted" style={{ fontSize: 12, marginTop: 14 }}>
        Pedido com dados fictícios de teste. Nenhuma cobrança é gerada nesta etapa.
      </p>
    </section>
  );
}

/** Dados preenchidos pelo comprador, para a etapa de revisão do pedido. */
export function ReviewDetails({
  order,
  address,
  customer,
}: {
  order: Order;
  address: CheckoutAddress;
  customer: CheckoutCustomer;
}) {
  const { shipping, payment } = order;
  const addressLine = [
    address.street && address.number ? `${address.street}, ${address.number}` : '',
    address.complement,
    address.cep,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="ck-card" aria-label="Dados do pedido">
      <h2 className="ck-section-title">Dados do pedido</h2>

      <div className="ck-row">
        <UserRound size={20} aria-hidden="true" />
        <div>
          <p style={{ fontWeight: 600 }}>{customer.fullName || 'Não informado'}</p>
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {customer.cpf || 'CPF não informado'}
          </p>
        </div>
      </div>

      <div className="ck-row" style={{ marginTop: 14 }}>
        <MapPin size={20} aria-hidden="true" />
        <div>
          <p style={{ fontWeight: 600 }}>Endereço de entrega</p>
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {addressLine || 'Não informado'}
          </p>
          {address.referencePoint && (
            <p className="ck-muted" style={{ fontSize: 13 }}>
              Referência: {address.referencePoint}
            </p>
          )}
        </div>
      </div>

      <div className="ck-row" style={{ marginTop: 14 }}>
        <Truck size={20} aria-hidden="true" />
        <div>
          <p style={{ fontWeight: 600 }}>{shipping.label}</p>
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {shipping.description} · {shipping.eta}
          </p>
        </div>
      </div>

      <div className="ck-row" style={{ marginTop: 14 }}>
        <CreditCard size={20} aria-hidden="true" />
        <div>
          <p style={{ fontWeight: 600 }}>{payment.label}</p>
          <p className="ck-muted" style={{ fontSize: 13 }}>
            {payment.description}
          </p>
        </div>
      </div>
    </section>
  );
}
