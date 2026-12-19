/**
 * Camada de dados fictícios de teste do checkout.
 *
 * Tudo aqui é dado de teste: serve para apresentar as informações do pedido e
 * conduzir o checkout enquanto a tela é construída. Nenhum dado é inventado sobre
 * produtos reais e nada é gravado no banco por este arquivo.
 */
import { money, validCpf } from '@/lib/checkout';
import type {
  CheckoutAddress,
  CheckoutCustomer,
  CheckoutItem,
  DataResult,
  FieldErrors,
  Order,
  OrderConfirmation,
  OrderDraft,
  OrderTotals,
  PaymentId,
  PaymentOption,
  ShippingId,
  ShippingOption,
} from '@/lib/checkout-types';

/** Atraso padrão das simulações, em milissegundos. */
const DELAY_MS = 900;

/** Atraso do cenário lento, para testar o estado de carregamento prolongado. */
const SLOW_DELAY_MS = 4000;

export const formatCents = (cents: number): string => money((cents || 0) / 100);

export const onlyDigits = (value: string): string => (value ?? '').replace(/\D/g, '');

export function formatCep(value: string): string {
  return onlyDigits(value).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
}

export function formatCpf(value: string): string {
  return onlyDigits(value)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

/* ------------------------------------------------------------------ */
/* Dados fictícios de teste                                             */
/* ------------------------------------------------------------------ */

/** Item de teste usado quando a tela não recebe um produto real. */
export const MOCK_ITEM: CheckoutItem = {
  id: 'item-teste-001',
  slug: 'item-de-teste',
  title: 'Produto de teste',
  subtitle: 'Dados fictícios para demonstração do checkout',
  image: '',
  imageAlt: 'Imagem do produto de teste',
  unitPriceCents: 320000,
  quantity: 1,
  sellerName: 'Anunciante de teste',
  sellerLocation: 'Cidade de teste - UF',
};

export const MOCK_SHIPPING_OPTIONS: ShippingOption[] = [
  {
    id: 'standard',
    label: 'Entrega padrão',
    description: 'Envio pelos correios com rastreio',
    eta: 'Em até 8 dias úteis',
    priceCents: 3490,
    originalPriceCents: 5933,
    available: true,
  },
  {
    id: 'express',
    label: 'Entrega expressa',
    description: 'Envio prioritário com rastreio',
    eta: 'Em até 3 dias úteis',
    priceCents: 4490,
    originalPriceCents: 5320,
    available: true,
  },
  {
    id: 'pickup',
    label: 'Retirar com o anunciante',
    description: 'Combinar horário e local com o anunciante',
    eta: 'A combinar',
    priceCents: 0,
    originalPriceCents: null,
    available: true,
  },
];

export const MOCK_PAYMENT_OPTIONS: PaymentOption[] = [
  {
    id: 'pix',
    label: 'Pix',
    description: 'Confirmação imediata',
    badge: 'Desconto aplicado',
    discountCents: 9600,
    available: true,
  },
  {
    id: 'nupay',
    label: 'NuPay',
    description: 'Saldo, crédito ou limite adicional',
    badge: 'Parcelamento até 24x',
    discountCents: 0,
    available: false,
    unavailableReason: 'Indisponível neste checkout de teste.',
  },
  {
    id: 'card',
    label: 'Cartão de crédito',
    description: 'Parcelamento em até 12x',
    badge: null,
    discountCents: 0,
    available: false,
    unavailableReason: 'Indisponível neste checkout de teste. Nenhum dado de cartão é coletado.',
  },
];

/** Endereço e comprador de teste, para preencher a tela com um clique. */
export const MOCK_ADDRESS: CheckoutAddress = {
  cep: '67145-101',
  street: 'Rua de teste',
  number: '25',
  complement: 'Apto 2',
  referencePoint: 'Próximo à praça',
  mainAddress: true,
};

export const MOCK_CUSTOMER: CheckoutCustomer = {
  fullName: 'Cliente de Teste',
  cpf: '529.982.247-25',
};

export const MOCK_DRAFT: OrderDraft = {
  address: MOCK_ADDRESS,
  customer: MOCK_CUSTOMER,
  shippingId: 'standard',
  paymentId: 'pix',
  twoCards: false,
  couponCode: '',
};

/** Cupom de teste aceito pela camada de dados. */
export const MOCK_COUPON = { code: 'PROMO30', discountCents: 3000 };

/* ------------------------------------------------------------------ */
/* Cálculo do pedido                                                    */
/* ------------------------------------------------------------------ */

/** Valor da garantia, em centavos. Regra de teste: 6% do produto. */
export function guaranteeCents(item: CheckoutItem): number {
  return Math.round(item.unitPriceCents * item.quantity * 0.06);
}

export function findShipping(id: ShippingId): ShippingOption {
  return MOCK_SHIPPING_OPTIONS.find((option) => option.id === id) ?? MOCK_SHIPPING_OPTIONS[0];
}

export function findPayment(id: PaymentId): PaymentOption {
  return MOCK_PAYMENT_OPTIONS.find((option) => option.id === id) ?? MOCK_PAYMENT_OPTIONS[0];
}

export function calculateTotals(
  item: CheckoutItem,
  shipping: ShippingOption,
  payment: PaymentOption,
  couponDiscountCents = 0,
): OrderTotals {
  const productCents = Math.round(item.unitPriceCents) * Math.max(1, item.quantity);
  const guarantee = guaranteeCents(item);
  const deliveryCents = shipping.priceCents;
  const discountCents = payment.discountCents + Math.max(0, couponDiscountCents);
  const totalCents = Math.max(0, productCents + guarantee + deliveryCents - discountCents);
  const shippingSaving =
    shipping.originalPriceCents && shipping.originalPriceCents > shipping.priceCents
      ? shipping.originalPriceCents - shipping.priceCents
      : 0;
  return {
    productCents,
    guaranteeCents: guarantee,
    deliveryCents,
    discountCents,
    totalCents,
    savingsCents: discountCents + shippingSaving,
  };
}

export function buildOrder(
  item: CheckoutItem,
  shippingId: ShippingId,
  paymentId: PaymentId,
  couponDiscountCents = 0,
): Order {
  const shipping = findShipping(shippingId);
  const payment = findPayment(paymentId);
  return {
    item,
    shipping,
    payment,
    totals: calculateTotals(item, shipping, payment, couponDiscountCents),
  };
}

export function couponDiscount(code: string): number {
  return onlyDigits(code) && code.trim().toUpperCase() === MOCK_COUPON.code
    ? MOCK_COUPON.discountCents
    : 0;
}

/* ------------------------------------------------------------------ */
/* Validação                                                            */
/* ------------------------------------------------------------------ */

export function validateAddress(address: CheckoutAddress): FieldErrors {
  const errors: FieldErrors = {};
  if (onlyDigits(address.cep).length !== 8) errors.cep = 'Informe um CEP com 8 dígitos.';
  if (address.street.trim().length < 3) errors.street = 'Informe a rua.';
  if (address.number.trim().length === 0) errors.number = 'Informe o número.';
  return errors;
}

export function validateCustomer(customer: CheckoutCustomer): FieldErrors {
  const errors: FieldErrors = {};
  if (customer.fullName.trim().split(/\s+/).filter(Boolean).length < 2) {
    errors.fullName = 'Informe nome e sobrenome.';
  }
  if (!validCpf(customer.cpf)) errors.cpf = 'Informe um CPF válido.';
  return errors;
}

export function validateDraft(draft: OrderDraft): FieldErrors {
  return { ...validateAddress(draft.address), ...validateCustomer(draft.customer) };
}

export function hasErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}

export function firstError(errors: FieldErrors): string {
  const values = Object.values(errors).filter(Boolean) as string[];
  return values[0] ?? '';
}

/* ------------------------------------------------------------------ */
/* Estados assíncronos simulados                                        */
/* ------------------------------------------------------------------ */

/** Cenário usado para testar cada estado da tela. */
export type Scenario = 'success' | 'error' | 'slow';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function protocol(): string {
  const random = Math.floor(Math.random() * 1_000_000)
    .toString()
    .padStart(6, '0');
  return `TESTE-${random}`;
}

/** Simula o carregamento inicial do pedido. */
export async function loadOrder(
  item: CheckoutItem = MOCK_ITEM,
  scenario: Scenario = 'success',
): Promise<DataResult<Order>> {
  await wait(scenario === 'slow' ? SLOW_DELAY_MS : DELAY_MS);
  if (scenario === 'error') {
    return { ok: false, error: 'Não foi possível carregar o pedido de teste. Tente novamente.' };
  }
  return { ok: true, data: buildOrder(item, 'standard', 'pix') };
}

/** Simula o envio do pedido: valida os dados e devolve a confirmação. */
export async function submitOrder(
  draft: OrderDraft,
  item: CheckoutItem = MOCK_ITEM,
  scenario: Scenario = 'success',
): Promise<DataResult<OrderConfirmation>> {
  await wait(scenario === 'slow' ? SLOW_DELAY_MS : DELAY_MS);

  const fieldErrors = validateDraft(draft);
  if (hasErrors(fieldErrors)) {
    return { ok: false, error: 'Revise os campos destacados.', fieldErrors };
  }
  if (scenario === 'error') {
    return {
      ok: false,
      error: 'Não foi possível registrar o pedido de teste. Verifique os dados e tente novamente.',
    };
  }

  const shipping = findShipping(draft.shippingId);
  const payment = findPayment(draft.paymentId);
  if (!shipping.available) {
    return { ok: false, error: 'A forma de entrega escolhida não está disponível.' };
  }
  if (!payment.available) {
    return { ok: false, error: 'A forma de pagamento escolhida não está disponível.' };
  }

  return {
    ok: true,
    data: {
      protocol: protocol(),
      createdAt: new Date().toISOString(),
      order: buildOrder(item, draft.shippingId, draft.paymentId, couponDiscount(draft.couponCode)),
      draft,
    },
  };
}
