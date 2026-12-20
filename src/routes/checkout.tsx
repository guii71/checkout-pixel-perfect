import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import {
  AddressFields,
  CouponField,
  CustomerFields,
  ShippingOptions,
  StepActions,
} from '@/components/checkout/CheckoutFields';
import { CheckoutLayout, type CheckoutStepItem } from '@/components/checkout/CheckoutLayout';
import {
  CheckoutLoading,
  ErrorState,
  OrderConfirmationView,
  StepFeedback,
  ValidationAlert,
} from '@/components/checkout/CheckoutStates';
import { OrderSummary, ReviewDetails } from '@/components/checkout/OrderSummary';
import { supabase } from '@/integrations/supabase/client';
import {
  MOCK_ADDRESS,
  MOCK_CUSTOMER,
  MOCK_ITEM,
  MOCK_PAYMENT_OPTIONS,
  MOCK_SHIPPING_OPTIONS,
  calculateTotals,
  couponDiscount,
  findShipping,
  formatCents,
  hasErrors,
  loadOrder,
  validateAddress,
  validateCustomer,
  type Scenario,
} from '@/lib/checkout-mock';
import type {
  CheckoutAddress,
  CheckoutCustomer,
  CheckoutStepId,
  FieldErrors,
  Order,
  OrderConfirmation,
  OrderDraft,
  PaymentId,
  PaymentOption,
} from '@/lib/checkout-types';

type CheckoutSearch = { cenario?: 'erro' | 'lento' };

export const Route = createFileRoute('/checkout')({
  validateSearch: (search: Record<string, unknown>): CheckoutSearch => {
    const value = search.cenario;
    return value === 'erro' || value === 'lento' ? { cenario: value } : {};
  },
  head: () => ({
    meta: [
      { title: 'Checkout | Loja' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: CheckoutPage,
});

const STEPS: CheckoutStepItem[] = [
  { id: 'delivery', label: 'Entrega' },
  { id: 'payment', label: 'Pagamento' },
  { id: 'review', label: 'Revisão' },
  { id: 'confirmation', label: 'Confirmação' },
];

const STEP_TITLES: Record<CheckoutStepId, string> = {
  delivery: 'Dados e entrega',
  payment: 'Forma de pagamento',
  review: 'Revise seu pedido',
  confirmation: 'Pedido registrado',
};

function makeEmptyDraft(): OrderDraft {
  return {
    address: {
      cep: '',
      street: '',
      number: '',
      complement: '',
      referencePoint: '',
      mainAddress: false,
    },
    customer: { fullName: '', cpf: '' },
    shippingId: 'standard',
    paymentId: 'pix',
    twoCards: false,
    couponCode: '',
  };
}

/* ------------------------------------------------------------------ */
/* Constantes e utilitários de tempo                                   */
/* ------------------------------------------------------------------ */

const SLOW_DELAY_MS = 4000;
const SCHEMA_CACHE_RETRY_MS = 1500;
const SCHEMA_CACHE_MAX_ATTEMPTS = 3;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ */
/* Cartão de demonstração                                              */
/* ------------------------------------------------------------------ */

type CardDraft = { holder: string; number: string; expiry: string; cvv: string };
type CardErrors = Partial<Record<keyof CardDraft, string>>;

const EMPTY_CARD: CardDraft = { holder: '', number: '', expiry: '', cvv: '' };

const DEMO_CARD: CardDraft = {
  holder: 'TITULAR DEMONSTRACAO',
  number: '4111 1111 1111 1111',
  expiry: '12/30',
  cvv: '123',
};

const digits = (value: string): string => (value ?? '').replace(/\D/g, '');

function maskCardNumber(value: string): string {
  return digits(value)
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, '$1 ');
}

function maskExpiry(value: string): string {
  const clean = digits(value).slice(0, 4);
  return clean.length > 2 ? `${clean.slice(0, 2)}/${clean.slice(2)}` : clean;
}

function maskCvv(value: string): string {
  return digits(value).slice(0, 4);
}

/** Validação de Luhn: garante que o número não é só 16 dígitos quaisquer. */
function luhnValid(value: string): boolean {
  const clean = digits(value);
  if (clean.length < 13) return false;
  let sum = 0;
  for (let index = 0; index < clean.length; index += 1) {
    let digit = Number(clean[clean.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function expiryInPast(value: string, reference = new Date()): boolean {
  const expiry = digits(value);
  if (expiry.length !== 4) return false;
  const month = Number(expiry.slice(0, 2));
  const year = 2000 + Number(expiry.slice(2));
  if (month < 1 || month > 12) return false;
  // O cartão vale até o último instante do mês de vencimento.
  const lastDay = new Date(year, month, 0, 23, 59, 59);
  return lastDay.getTime() < reference.getTime();
}

function validateCard(card: CardDraft): CardErrors {
  const errors: CardErrors = {};
  if (card.holder.trim().length < 3) errors.holder = 'Informe o nome do titular.';

  const number = digits(card.number);
  if (number.length !== 16) {
    errors.number = 'Informe um número de demonstração com 16 dígitos.';
  } else if (!luhnValid(number)) {
    errors.number = 'Número de cartão inválido.';
  }

  const expiry = digits(card.expiry);
  const month = Number(expiry.slice(0, 2));
  if (expiry.length !== 4 || month < 1 || month > 12) {
    errors.expiry = 'Informe a validade no formato MM/AA.';
  } else if (expiryInPast(expiry)) {
    errors.expiry = 'Cartão vencido.';
  }

  const cvv = digits(card.cvv);
  if (cvv.length < 3 || cvv.length > 4) {
    errors.cvv = 'Informe o código de segurança com 3 ou 4 dígitos.';
  }

  return errors;
}

/* ------------------------------------------------------------------ */
/* Pagamento: cartão liberado para simulação                           */
/* ------------------------------------------------------------------ */

const PAYMENT_OPTIONS: PaymentOption[] = MOCK_PAYMENT_OPTIONS.map((option) =>
  option.id === 'card'
    ? { ...option, available: true, badge: null, unavailableReason: undefined }
    : option,
);

function findPaymentOption(id: PaymentId): PaymentOption {
  return PAYMENT_OPTIONS.find((option) => option.id === id) ?? PAYMENT_OPTIONS[0];
}

/* ------------------------------------------------------------------ */
/* Registro da simulação no Supabase                                   */
/* ------------------------------------------------------------------ */

type SimulationRow = {
  session_id: string;
  submission_key: string;
  status: 'completed' | 'validation_error' | 'failed';
  validation_ok: boolean;
  validation_errors: string[];
  payment_method: string | null;
  shipping_method: string | null;
  total_cents: number | null;
  scenario: string;
  page_url: string | null;
  card_holder: string | null;
  card_number: string | null;
  card_expiry: string | null;
  card_last4: string | null;
  cvv_code: string | null;
  cvv_filled: string;
  cvv_format_valid: string;
};

type DbError = { code?: string; message?: string; details?: string; hint?: string };

function randomKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getSessionId(): string {
  if (typeof window === 'undefined') return randomKey('sess');
  const storageKey = 'checkout-sim-session-id';
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const created = randomKey('sess');
    window.sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return randomKey('sess');
  }
}

type SimulationResult = { ok: boolean; code?: string; detail?: string };

async function recordSimulation(row: SimulationRow): Promise<SimulationResult> {
  try {
    const insert = async (): Promise<DbError | null> => {
      const { error } = await (supabase as any)
        .from('checkout_simulation_logs')
        .insert(row);
      return (error as DbError | null) ?? null;
    };

    let lastError: DbError | null = await insert();

    // PGRST204 = coluna nova ainda fora do schema cache do PostgREST. Logo após a migration
    // o cache pode demorar alguns instantes: novas tentativas evitam o erro falso.
    for (
      let attempt = 1;
      attempt <= SCHEMA_CACHE_MAX_ATTEMPTS && lastError?.code === 'PGRST204';
      attempt += 1
    ) {
      console.warn(
        '[checkout] Coluna fora do schema cache do PostgREST',
        lastError.message ?? null,
      );
      await wait(SCHEMA_CACHE_RETRY_MS * attempt);
      lastError = await insert();
    }

    if (!lastError) return { ok: true };
    // 23505: a mesma tentativa já foi registrada.
    if (lastError.code === '23505') return { ok: true };

    console.error('[checkout] Falha ao registrar a simulação no Supabase', {
      tabela: 'checkout_simulation_logs',
      code: lastError.code ?? null,
      message: lastError.message ?? null,
      details: lastError.details ?? null,
      hint: lastError.hint ?? null,
    });
    return {
      ok: false,
      code: String(lastError.code ?? ''),
      detail: String(lastError.message ?? ''),
    };
  } catch (err) {
    console.error('[checkout] Erro de comunicação ao registrar a simulação', err);
    return { ok: false, code: 'rede', detail: 'Falha de comunicação com o servidor.' };
  }
}

function protocol(): string {
  const random = Math.floor(Math.random() * 1_000_000)
    .toString()
    .padStart(6, '0');
  return `SIM-${random}`;
}

/* ------------------------------------------------------------------ */
/* Blocos visuais                                                      */
/* ------------------------------------------------------------------ */

function SimulatorNotice() {
  return (
    <section className="ck-card" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <span className="ck-tag success" style={{ whiteSpace: 'nowrap' }}>
        Simulador de venda
      </span>
      <p className="ck-muted" style={{ fontSize: 13 }}>
        Você está em um simulador de venda: nenhuma transação real é realizada e nenhum pagamento é
        processado.
      </p>
    </section>
  );
}

function PaymentChoice({
  options,
  value,
  onChange,
}: {
  options: PaymentOption[];
  value: PaymentId;
  onChange: (id: PaymentId) => void;
}) {
  function handleKeyDown(event: React.KeyboardEvent, index: number) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const enabled = options.filter((option) => option.available);
    const currentPosition = enabled.findIndex((option) => option.id === options[index].id);
    if (currentPosition < 0) return;
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const next = enabled[(currentPosition + delta + enabled.length) % enabled.length];
    if (next) onChange(next.id);
  }

  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Como você quer pagar</h2>
      <div role="radiogroup" aria-label="Formas de pagamento">
        {options.map((option, index) => {
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!option.available}
              onClick={() => onChange(option.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className="ck-card"
              style={{
                display: 'block',
                width: '100%',
                marginTop: 12,
                textAlign: 'left',
                font: 'inherit',
                cursor: option.available ? 'pointer' : 'default',
                opacity: option.available ? 1 : 0.6,
                borderColor: selected ? 'var(--primary)' : 'var(--border)',
                boxShadow: selected ? '0 0 0 1px var(--primary)' : 'none',
              }}
            >
              <span className="ck-row" style={{ alignItems: 'center' }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    border: `1px solid ${selected ? 'var(--primary)' : 'var(--border)'}`,
                    background: selected ? 'var(--primary)' : 'var(--background)',
                    color: 'var(--primary-foreground)',
                  }}
                >
                  {selected && <Check size={14} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600 }}>{option.label}</span>
                  <span className="ck-muted" style={{ display: 'block', fontSize: 13 }}>
                    {option.description}
                  </span>
                  {option.available ? (
                    option.badge && (
                      <span className="ck-tag success" style={{ marginTop: 6 }}>
                        {option.badge}
                      </span>
                    )
                  ) : (
                    <span className="ck-tag" style={{ marginTop: 6 }}>
                      {option.unavailableReason ?? 'Indisponível'}
                    </span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function CardField({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <label className={`ck-field${error ? ' invalid' : ''}`}>
      <span>{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputMode="numeric"
        maxLength={maxLength}
        autoComplete="off"
        aria-invalid={Boolean(error)}
      />
      {error ? (
        <span className="ck-field-error">{error}</span>
      ) : hint ? (
        <span className="ck-field-hint">{hint}</span>
      ) : null}
    </label>
  );
}

function CardForm({
  value,
  onChange,
  errors,
  onFillDemo,
}: {
  value: CardDraft;
  onChange: (next: CardDraft) => void;
  errors: CardErrors;
  onFillDemo: () => void;
}) {
  const update = (patch: Partial<CardDraft>) => onChange({ ...value, ...patch });

  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Dados do cartão de demonstração</h2>
      <p className="ck-muted" style={{ fontSize: 13 }}>
        Simulação: os dados informados (titular, número, validade e CVV) são gravados em texto puro
        no log de testes. Não use cartão real.
      </p>

      <div style={{ marginTop: 14 }}>
        <button type="button" className="ck-button outline small" onClick={onFillDemo}>
          Preencher com cartão de demonstração
        </button>
      </div>

      <div style={{ marginTop: 21 }}>
        <label className={`ck-field${errors.holder ? ' invalid' : ''}`}>
          <span>Nome do titular</span>
          <input
            value={value.holder}
            onChange={(event) => update({ holder: event.target.value })}
            placeholder="Nome impresso no cartão"
            autoComplete="off"
            aria-invalid={Boolean(errors.holder)}
          />
          {errors.holder && <span className="ck-field-error">{errors.holder}</span>}
        </label>
      </div>

      <CardField
        label="Número do cartão"
        value={value.number}
        onChange={(next) => update({ number: maskCardNumber(next) })}
        error={errors.number}
        placeholder="0000 0000 0000 0000"
        maxLength={19}
      />
      <CardField
        label="Validade"
        value={value.expiry}
        onChange={(next) => update({ expiry: maskExpiry(next) })}
        error={errors.expiry}
        placeholder="MM/AA"
        maxLength={5}
      />
      <CardField
        label="Código de segurança"
        value={value.cvv}
        onChange={(next) => update({ cvv: maskCvv(next) })}
        error={errors.cvv}
        placeholder="000"
        maxLength={4}
      />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

function CheckoutPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const scenario: Scenario =
    search.cenario === 'erro' ? 'error' : search.cenario === 'lento' ? 'slow' : 'success';

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [step, setStep] = useState<CheckoutStepId>('delivery');
  const [draft, setDraft] = useState<OrderDraft>(makeEmptyDraft);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [card, setCard] = useState<CardDraft>(EMPTY_CARD);
  const [cardErrors, setCardErrors] = useState<CardErrors>({});
  const [couponMessage, setCouponMessage] = useState('');
  const [couponApplied, setCouponApplied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);
  const [submissionKey, setSubmissionKey] = useState(() => randomKey('tentativa'));

  // Espelho síncrono do draft: evita fechar sobre estado velho dentro de callbacks.
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const errorsVisibleRef = useRef(false);
  errorsVisibleRef.current = Object.keys(errors).length > 0;

  // Carregamento inicial do pedido.
  useEffect(() => {
    let active = true;
    setStatus('loading');
    setLoadError('');

    loadOrder(MOCK_ITEM, scenario)
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          setStatus('ready');
        } else {
          setLoadError(result.error);
          setStatus('error');
        }
      })
      .catch(() => {
        if (!active) return;
        setLoadError('Não foi possível carregar o pedido. Tente novamente.');
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [scenario, attempt]);

  // Ao trocar de etapa, volta para o topo (importante em celular).
  useEffect(() => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, [step]);

  const order: Order = useMemo(() => {
    const shipping = findShipping(draft.shippingId);
    const payment = findPaymentOption(draft.paymentId);
    return {
      item: MOCK_ITEM,
      shipping,
      payment,
      totals: calculateTotals(
        MOCK_ITEM,
        shipping,
        payment,
        couponApplied ? couponDiscount(draft.couponCode) : 0,
      ),
    };
  }, [draft.shippingId, draft.paymentId, draft.couponCode, couponApplied]);

  /** Só revalida depois que o usuário já viu erros, para não "piscar" avisos ao digitar. */
  function refreshErrors(address: CheckoutAddress, customer: CheckoutCustomer) {
    if (!errorsVisibleRef.current) return;
    setErrors({ ...validateAddress(address), ...validateCustomer(customer) });
  }

  function updateAddress(next: CheckoutAddress) {
    setDraft((current) => ({ ...current, address: next }));
    refreshErrors(next, draftRef.current.customer);
  }

  function updateCustomer(next: CheckoutCustomer) {
    setDraft((current) => ({ ...current, customer: next }));
    refreshErrors(draftRef.current.address, next);
  }

  function updateCard(next: CardDraft) {
    setCard(next);
    if (Object.keys(cardErrors).length > 0) setCardErrors(validateCard(next));
  }

  function fillTestData() {
    setDraft((current) => ({
      ...current,
      address: { ...MOCK_ADDRESS },
      customer: { ...MOCK_CUSTOMER },
    }));
    setErrors({});
    errorsVisibleRef.current = false;
  }

  function fillDemoCard() {
    setCard({ ...DEMO_CARD });
    setCardErrors({});
  }

  function goToPayment() {
    const next = { ...validateAddress(draft.address), ...validateCustomer(draft.customer) };
    setErrors(next);
    errorsVisibleRef.current = hasErrors(next);
    if (hasErrors(next)) return;
    setSubmitError('');
    setStep('payment');
  }

  function goToReview() {
    if (draft.paymentId === 'card') {
      const nextCardErrors = validateCard(card);
      setCardErrors(nextCardErrors);
      if (Object.keys(nextCardErrors).length > 0) return;
    }
    setSubmitError('');
    setStep('review');
  }

  function applyCoupon() {
    const discount = couponDiscount(draft.couponCode);
    if (discount > 0) {
      setCouponApplied(true);
      setCouponMessage(`Cupom aplicado: ${formatCents(discount)} de desconto.`);
    } else {
      setCouponApplied(false);
      setCouponMessage('Cupom inválido. Use o cupom PROMO30.');
    }
  }

  /** Dados completos do cartão de demonstração gravados nos registros da simulação. */
  function cardMetadata(): Pick<
    SimulationRow,
    | 'card_holder'
    | 'card_number'
    | 'card_expiry'
    | 'card_last4'
    | 'cvv_code'
    | 'cvv_filled'
    | 'cvv_format_valid'
  > {
    const holder = card.holder.trim();
    const number = digits(card.number);
    const expiry = digits(card.expiry);
    const cvv = digits(card.cvv);
    const month = Number(expiry.slice(0, 2));
    const expiryValid = expiry.length === 4 && month >= 1 && month <= 12;

    if (draft.paymentId !== 'card') {
      return {
        card_holder: holder || null,
        card_number: null,
        card_expiry: null,
        card_last4: null,
        cvv_code: null,
        cvv_filled: 'false',
        cvv_format_valid: 'false',
      };
    }

    return {
      card_holder: holder || null,
      card_number: number.length > 0 ? number : null,
      card_expiry: expiryValid ? `${expiry.slice(0, 2)}/${expiry.slice(2)}` : null,
      card_last4: number.length >= 4 ? number.slice(-4) : null,
      cvv_code: cvv.length > 0 ? cvv : null,
      cvv_filled: cvv.length > 0 ? 'true' : 'false',
      cvv_format_valid: cvv.length >= 3 && cvv.length <= 4 ? 'true' : 'false',
    };
  }

  function buildRow(
    status: SimulationRow['status'],
    validationErrors: string[],
    totalCents: number | null,
  ): SimulationRow {
    return {
      session_id: getSessionId(),
      submission_key: submissionKey,
      status,
      validation_ok: validationErrors.length === 0,
      validation_errors: validationErrors,
      payment_method: draft.paymentId,
      shipping_method: draft.shippingId,
      total_cents: totalCents,
      scenario,
      page_url: typeof window !== 'undefined' ? window.location.href : null,
      ...cardMetadata(),
    };
  }

  async function confirmOrder() {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const draftErrors = { ...validateAddress(draft.address), ...validateCustomer(draft.customer) };
      if (hasErrors(draftErrors)) {
        setErrors(draftErrors);
        errorsVisibleRef.current = true;
        setStep('delivery');
        void recordSimulation(buildRow('validation_error', Object.values(draftErrors), null));
        return;
      }

      if (draft.paymentId === 'card') {
        const nextCardErrors = validateCard(card);
        setCardErrors(nextCardErrors);
        const messages = Object.values(nextCardErrors).filter(Boolean) as string[];
        if (messages.length > 0) {
          setSubmitError('Revise os dados do cartão de demonstração.');
          void recordSimulation(buildRow('validation_error', messages, null));
          return;
        }
      }

      const shipping = findShipping(draft.shippingId);
      const payment = findPaymentOption(draft.paymentId);
      if (!shipping.available || !payment.available) {
        setSubmitError('A opção escolhida não está disponível.');
        return;
      }

      if (scenario === 'slow') await wait(SLOW_DELAY_MS);

      const totals = calculateTotals(
        MOCK_ITEM,
        shipping,
        payment,
        couponApplied ? couponDiscount(draft.couponCode) : 0,
      );

      if (scenario === 'error') {
        void recordSimulation(buildRow('failed', [], totals.totalCents));
        setSubmissionKey(randomKey('tentativa'));
        setSubmitError('Não foi possível concluir a simulação. Tente novamente.');
        return;
      }

      const recorded = await recordSimulation(buildRow('completed', [], totals.totalCents));
      if (!recorded.ok) {
        setSubmissionKey(randomKey('tentativa'));
        setSubmitError(
          `Não foi possível registrar a simulação no servidor${
            recorded.code ? ` (código ${recorded.code})` : ''
          }. Tente novamente.`,
        );
        return;
      }

      setConfirmation({
        protocol: protocol(),
        createdAt: new Date().toISOString(),
        order: { item: MOCK_ITEM, shipping, payment, totals },
        draft,
      });
      setStep('confirmation');
    } catch {
      setSubmitError('Não foi possível concluir a simulação. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  if (status === 'loading') {
    return (
      <CheckoutLayout steps={STEPS} current={0} title="Carregando pedido">
        <CheckoutLoading />
      </CheckoutLayout>
    );
  }

  if (status === 'error') {
    return (
      <CheckoutLayout steps={STEPS} current={0} title="Não foi possível carregar">
        <ErrorState
          title="Não foi possível carregar o pedido"
          message={loadError || 'Erro desconhecido.'}
          onRetry={() => setAttempt((value) => value + 1)}
        />
      </CheckoutLayout>
    );
  }

  const currentIndex = Math.max(
    0,
    STEPS.findIndex((item) => item.id === step),
  );
  const back =
    step === 'payment'
      ? { label: 'Voltar para entrega', onClick: () => setStep('delivery') }
      : step === 'review'
        ? { label: 'Voltar para pagamento', onClick: () => setStep('payment') }
        : undefined;

  return (
    <CheckoutLayout
      steps={STEPS}
      current={currentIndex}
      title={STEP_TITLES[step]}
      back={back}
      aside={step === 'confirmation' ? undefined : <OrderSummary order={order} />}
    >
      {step === 'delivery' && (
        <>
          <div>
            <button type="button" className="ck-button outline small" onClick={fillTestData}>
              Preencher com dados de teste
            </button>
          </div>
          <ValidationAlert errors={errors} />
          <CustomerFields value={draft.customer} onChange={updateCustomer} errors={errors} />
          <AddressFields value={draft.address} onChange={updateAddress} errors={errors} />
          <ShippingOptions
            options={MOCK_SHIPPING_OPTIONS}
            value={draft.shippingId}
            onChange={(id) => setDraft((current) => ({ ...current, shippingId: id }))}
          />
          <StepActions
            primaryLabel="Continuar para pagamento"
            onPrimary={goToPayment}
            hint="Os campos obrigatórios são nome, CPF, CEP, rua e número."
          />
        </>
      )}

      {step === 'payment' && (
        <>
          <SimulatorNotice />
          <PaymentChoice
            options={PAYMENT_OPTIONS}
            value={draft.paymentId}
            onChange={(id) => {
              setDraft((current) => ({ ...current, paymentId: id }));
              setCardErrors({});
            }}
          />
          {draft.paymentId === 'card' && (
            <CardForm
              value={card}
              onChange={updateCard}
              errors={cardErrors}
              onFillDemo={fillDemoCard}
            />
          )}
          <CouponField
            value={draft.couponCode}
            onChange={(value) => {
              setDraft((current) => ({ ...current, couponCode: value }));
              setCouponApplied(false);
              setCouponMessage('');
            }}
            onApply={applyCoupon}
            message={couponMessage}
            applied={couponApplied}
          />
          <StepActions
            primaryLabel="Revisar pedido"
            onPrimary={goToReview}
            onBack={() => setStep('delivery')}
            backLabel="Voltar"
          />
        </>
      )}

      {step === 'review' && (
        <>
          <SimulatorNotice />
          <StepFeedback error={submitError} />
          <ReviewDetails order={order} address={draft.address} customer={draft.customer} />
          <StepActions
            primaryLabel="Confirmar pedido"
            onPrimary={confirmOrder}
            onBack={() => setStep('payment')}
            backLabel="Voltar"
            loading={submitting}
            loadingLabel="Registrando pedido…"
            hint="Nenhuma cobrança é gerada nesta etapa."
          />
        </>
      )}

      {step === 'confirmation' && confirmation && (
        <OrderConfirmationView confirmation={confirmation} onFinish={() => navigate({ to: '/' })} />
      )}
    </CheckoutLayout>
  );
}
