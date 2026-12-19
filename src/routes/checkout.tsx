import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import {
  AddressFields,
  CouponField,
  CustomerFields,
  PaymentOptions,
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
import {
  MOCK_ADDRESS,
  MOCK_CUSTOMER,
  MOCK_ITEM,
  MOCK_PAYMENT_OPTIONS,
  MOCK_SHIPPING_OPTIONS,
  buildOrder,
  couponDiscount,
  formatCents,
  hasErrors,
  loadOrder,
  submitOrder,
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

const EMPTY_ADDRESS: CheckoutAddress = {
  cep: '',
  street: '',
  number: '',
  complement: '',
  referencePoint: '',
  mainAddress: false,
};

const EMPTY_CUSTOMER: CheckoutCustomer = { fullName: '', cpf: '' };

const EMPTY_DRAFT: OrderDraft = {
  address: EMPTY_ADDRESS,
  customer: EMPTY_CUSTOMER,
  shippingId: 'standard',
  paymentId: 'pix',
  twoCards: false,
  couponCode: '',
};

function CheckoutPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const scenario: Scenario =
    search.cenario === 'erro' ? 'error' : search.cenario === 'lento' ? 'slow' : 'success';

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [step, setStep] = useState<CheckoutStepId>('delivery');
  const [draft, setDraft] = useState<OrderDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [couponMessage, setCouponMessage] = useState('');
  const [couponApplied, setCouponApplied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);

  // Carregamento inicial do pedido de teste.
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
        setLoadError('Não foi possível carregar o pedido de teste. Tente novamente.');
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

  const order: Order = useMemo(
    () =>
      buildOrder(
        MOCK_ITEM,
        draft.shippingId,
        draft.paymentId,
        couponApplied ? couponDiscount(draft.couponCode) : 0,
      ),
    [draft.shippingId, draft.paymentId, draft.couponCode, couponApplied],
  );

  function refreshErrors(address: CheckoutAddress, customer: CheckoutCustomer) {
    if (Object.keys(errors).length === 0) return;
    setErrors({ ...validateAddress(address), ...validateCustomer(customer) });
  }

  function updateAddress(next: CheckoutAddress) {
    setDraft((current) => ({ ...current, address: next }));
    refreshErrors(next, draft.customer);
  }

  function updateCustomer(next: CheckoutCustomer) {
    setDraft((current) => ({ ...current, customer: next }));
    refreshErrors(draft.address, next);
  }

  function fillTestData() {
    setDraft((current) => ({
      ...current,
      address: { ...MOCK_ADDRESS },
      customer: { ...MOCK_CUSTOMER },
    }));
    setErrors({});
  }

  function goToPayment() {
    const next = { ...validateAddress(draft.address), ...validateCustomer(draft.customer) };
    setErrors(next);
    if (hasErrors(next)) return;
    setSubmitError('');
    setStep('payment');
  }

  function applyCoupon() {
    const discount = couponDiscount(draft.couponCode);
    if (discount > 0) {
      setCouponApplied(true);
      setCouponMessage(`Cupom aplicado: ${formatCents(discount)} de desconto.`);
    } else {
      setCouponApplied(false);
      setCouponMessage('Cupom inválido. Use o cupom de teste PROMO30.');
    }
  }

  async function confirmOrder() {
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await submitOrder(draft, MOCK_ITEM, scenario);
      if (result.ok) {
        setConfirmation(result.data);
        setStep('confirmation');
      } else if (result.fieldErrors) {
        setErrors(result.fieldErrors);
        setStep('delivery');
      } else {
        setSubmitError(result.error);
      }
    } catch {
      setSubmitError('Não foi possível registrar o pedido de teste. Tente novamente.');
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
          <PaymentOptions
            options={MOCK_PAYMENT_OPTIONS}
            value={draft.paymentId}
            onChange={(id) => setDraft((current) => ({ ...current, paymentId: id }))}
          />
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
            onPrimary={() => setStep('review')}
            onBack={() => setStep('delivery')}
            backLabel="Voltar"
          />
        </>
      )}

      {step === 'review' && (
        <>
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
        <OrderConfirmationView
          confirmation={confirmation}
          onFinish={() => navigate({ to: '/' })}
        />
      )}
    </CheckoutLayout>
  );
}
