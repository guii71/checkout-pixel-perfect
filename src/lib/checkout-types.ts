/**
 * Tipos do checkout.
 * Camada de dados: nenhuma regra visual aqui, apenas a forma dos dados.
 */

/** Etapas do checkout, na ordem em que aparecem. */
export type CheckoutStepId = 'delivery' | 'payment' | 'review' | 'confirmation';

export type ShippingId = 'standard' | 'express' | 'pickup';

export type PaymentId = 'pix' | 'nupay' | 'card';

/** Estado de qualquer bloco assíncrono do checkout. */
export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/** Endereço de entrega. */
export type CheckoutAddress = {
  cep: string;
  street: string;
  number: string;
  complement: string;
  referencePoint: string;
  mainAddress: boolean;
};

/** Dados do comprador. */
export type CheckoutCustomer = {
  fullName: string;
  cpf: string;
};

/** Item do pedido. */
export type CheckoutItem = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  image: string;
  imageAlt: string;
  unitPriceCents: number;
  quantity: number;
  sellerName: string;
  sellerLocation: string;
};

/** Opção de entrega. */
export type ShippingOption = {
  id: ShippingId;
  label: string;
  description: string;
  eta: string;
  priceCents: number;
  originalPriceCents: number | null;
  available: boolean;
  unavailableReason?: string;
};

/** Opção de pagamento. */
export type PaymentOption = {
  id: PaymentId;
  label: string;
  description: string;
  badge: string | null;
  discountCents: number;
  available: boolean;
  unavailableReason?: string;
};

/** Totais do pedido, em centavos. */
export type OrderTotals = {
  productCents: number;
  guaranteeCents: number;
  deliveryCents: number;
  discountCents: number;
  totalCents: number;
  savingsCents: number;
};

/** Pedido montado a partir do item, da entrega e do pagamento escolhidos. */
export type Order = {
  item: CheckoutItem;
  shipping: ShippingOption;
  payment: PaymentOption;
  totals: OrderTotals;
};

/** Tudo o que a tela de checkout guarda enquanto o usuário preenche. */
export type OrderDraft = {
  address: CheckoutAddress;
  customer: CheckoutCustomer;
  shippingId: ShippingId;
  paymentId: PaymentId;
  twoCards: boolean;
  couponCode: string;
};

/** Erros de validação por campo. Vazio significa que o campo está válido. */
export type FieldErrors = Partial<Record<keyof CheckoutAddress | keyof CheckoutCustomer, string>>;

/** Resultado da simulação de envio do pedido. */
export type OrderConfirmation = {
  protocol: string;
  createdAt: string;
  order: Order;
  draft: OrderDraft;
};

/** Resultado padrão das funções assíncronas da camada de dados. */
export type DataResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: FieldErrors };
