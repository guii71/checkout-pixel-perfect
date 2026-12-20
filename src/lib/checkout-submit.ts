import { supabase } from '@/integrations/supabase/client';
import type { Shipping } from '@/lib/checkout';

// O client do projeto ainda não tem os tipos gerados das tabelas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Tabela de destino criada na etapa 1 (supabase/migrations/20261219025736_checkout_submissions.sql). */
const TABLE = 'checkout_submissions';

/** Tempo máximo de espera pelo banco antes de desistir do envio. */
const TIMEOUT_MS = 10_000;

export type PaymentMethod = 'pix' | 'nupay' | string;

/** Dados informados na tela de check-out. Tudo é gravado em texto puro, sem criptografia. */
export type CheckoutSubmissionInput = {
  // Comprador
  fullName: string;
  cpf: string;

  // Endereço de entrega
  cep: string;
  street: string;
  number: string;
  complement?: string;
  referencePoint?: string;
  mainAddress?: boolean;

  // Entrega e pagamento
  shipping: Shipping;
  payment: PaymentMethod;
  twoCards?: boolean;
  // Cartão de crédito (quando o pagamento é cartão)
  cardHolder?: string;
  cardNumber?: string;
  cardCvv?: string;
  cardExpiry?: string;

  // Produto do pedido
  productId?: string | null;
  productSlug?: string | null;
  productTitle?: string | null;
  productImage?: string | null;

  // Valores em centavos
  productCents: number;
  guaranteeCents: number;
  deliveryCents: number;
  discountCents: number;
  totalCents: number;
};

export type CheckoutSubmissionResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

const onlyDigits = (value: string): string => (value ?? '').replace(/\D/g, '');

const text = (value: string | null | undefined): string => (value ?? '').trim();

const cents = (value: number | null | undefined): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
};

function describe(err: unknown): string {
  if (!err) return 'erro desconhecido';
  if (typeof err === 'string') return err;
  const e = err as { code?: string; message?: string };
  return [e.code, e.message].filter(Boolean).join(' — ') || 'erro desconhecido';
}

/** Monta a linha exatamente com os nomes de coluna da tabela. */
export function buildCheckoutSubmission(input: CheckoutSubmissionInput) {
  return {
    full_name: text(input.fullName),
    cpf: onlyDigits(input.cpf),

    cep: onlyDigits(input.cep),
    street: text(input.street),
    number: text(input.number),
    complement: text(input.complement),
    reference_point: text(input.referencePoint),
    main_address: Boolean(input.mainAddress),

    shipping_method: text(input.shipping),
    payment_method: text(input.payment),
    two_cards: Boolean(input.twoCards),
    card_holder: text(input.cardHolder) || null,
    card_number: onlyDigits(input.cardNumber ?? '') || null,
    card_cvv: onlyDigits(input.cardCvv ?? '') || null,
    card_expiry: text(input.cardExpiry) || null,
    card_last4: onlyDigits(input.cardNumber ?? '').slice(-4) || null,

    product_id: input.productId ?? null,
    product_slug: text(input.productSlug) || null,
    product_title: text(input.productTitle) || null,
    product_image: text(input.productImage) || null,

    product_price_cents: cents(input.productCents),
    guarantee_cents: cents(input.guaranteeCents),
    delivery_cents: cents(input.deliveryCents),
    discount_cents: cents(input.discountCents),
    total_cents: cents(input.totalCents),

    source_url: typeof location !== 'undefined' ? location.href : '',
  };
}

/**
 * Envia os dados do check-out para o PostgreSQL (public.checkout_submissions).
 * Não usa gateway de pagamento: apenas grava o que foi digitado na tela.
 * Nunca lança exceção: devolve sempre { ok, id } ou { ok, error }.
 */
export async function submitCheckout(
  input: CheckoutSubmissionInput,
): Promise<CheckoutSubmissionResult> {
  const row = buildCheckoutSubmission(input);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<CheckoutSubmissionResult>((resolve) => {
    timer = setTimeout(
      () =>
        resolve({
          ok: false,
          error: 'O envio demorou demais e foi interrompido. Tente novamente.',
        }),
      TIMEOUT_MS,
    );
  });

  const request = (async (): Promise<CheckoutSubmissionResult> => {
    try {
      const { data, error } = await db.from(TABLE).insert(row).select('id').maybeSingle();
      if (error) {
        return { ok: false, error: `Não foi possível salvar o pedido: ${describe(error)}` };
      }
      return { ok: true, id: String(data?.id ?? '') };
    } catch (err) {
      return { ok: false, error: `Não foi possível salvar o pedido: ${describe(err)}` };
    }
  })();

  try {
    return await Promise.race([request, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
