import type { ReactNode } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { formatCents, formatCep, formatCpf } from '@/lib/checkout-mock';
import type {
  CheckoutAddress,
  CheckoutCustomer,
  FieldErrors,
  PaymentId,
  PaymentOption,
  ShippingId,
  ShippingOption,
} from '@/lib/checkout-types';

/* ------------------------------------------------------------------ */
/* Peças internas                                                       */
/* ------------------------------------------------------------------ */

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  inputMode?: 'text' | 'numeric';
  maxLength?: number;
};

function Field({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder,
  inputMode,
  maxLength,
}: FieldProps) {
  return (
    <label className={`ck-field${error ? ' invalid' : ''}`}>
      <span>{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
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

type OptionCardProps = {
  selected: boolean;
  disabled?: boolean;
  title: string;
  description: string;
  meta?: string;
  badge?: string | null;
  price?: ReactNode;
  onSelect: () => void;
};

/** Cartão selecionável com marcação de escolha, no padrão de borda e raio do site. */
function OptionCard({
  selected,
  disabled,
  title,
  description,
  meta,
  badge,
  price,
  onSelect,
}: OptionCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className="ck-card"
      style={{
        display: 'block',
        width: '100%',
        marginTop: 12,
        textAlign: 'left',
        font: 'inherit',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.6 : 1,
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
          <span style={{ display: 'block', fontWeight: 600 }}>{title}</span>
          <span className="ck-muted" style={{ display: 'block', fontSize: 13 }}>
            {description}
          </span>
          {meta && (
            <span className="ck-muted" style={{ display: 'block', fontSize: 13 }}>
              {meta}
            </span>
          )}
          {badge && (
            <span
              className={disabled ? 'ck-tag' : 'ck-tag success'}
              style={{ marginTop: 6 }}
            >
              {badge}
            </span>
          )}
        </span>
        {price && <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{price}</span>}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Opções de entrega e pagamento                                        */
/* ------------------------------------------------------------------ */

export function ShippingOptions({
  options,
  value,
  onChange,
}: {
  options: ShippingOption[];
  value: ShippingId;
  onChange: (id: ShippingId) => void;
}) {
  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Como você quer receber</h2>
      <div role="radiogroup" aria-label="Formas de entrega">
        {options.map((option) => (
          <OptionCard
            key={option.id}
            selected={value === option.id}
            disabled={!option.available}
            title={option.label}
            description={option.description}
            meta={option.eta}
            badge={option.available ? null : option.unavailableReason ?? 'Indisponível'}
            price={
              option.priceCents === 0 ? (
                'Sem custo'
              ) : (
                <>
                  {option.originalPriceCents && option.originalPriceCents > option.priceCents && (
                    <s className="ck-muted" style={{ fontWeight: 400, marginRight: 6 }}>
                      {formatCents(option.originalPriceCents)}
                    </s>
                  )}
                  {formatCents(option.priceCents)}
                </>
              )
            }
            onSelect={() => onChange(option.id)}
          />
        ))}
      </div>
    </section>
  );
}

export function PaymentOptions({
  options,
  value,
  onChange,
}: {
  options: PaymentOption[];
  value: PaymentId;
  onChange: (id: PaymentId) => void;
}) {
  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Como você quer pagar</h2>
      <div role="radiogroup" aria-label="Formas de pagamento">
        {options.map((option) => (
          <OptionCard
            key={option.id}
            selected={value === option.id}
            disabled={!option.available}
            title={option.label}
            description={option.description}
            badge={option.available ? option.badge : option.unavailableReason ?? 'Indisponível'}
            onSelect={() => onChange(option.id)}
          />
        ))}
      </div>
      <p className="ck-muted" style={{ fontSize: 12, marginTop: 14 }}>
        Nenhum dado de cartão é coletado nesta etapa.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Formulários                                                          */
/* ------------------------------------------------------------------ */

export function AddressFields({
  value,
  onChange,
  errors = {},
}: {
  value: CheckoutAddress;
  onChange: (next: CheckoutAddress) => void;
  errors?: FieldErrors;
}) {
  const update = (patch: Partial<CheckoutAddress>) => onChange({ ...value, ...patch });

  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Endereço de entrega</h2>

      <Field
        label="CEP"
        value={value.cep}
        onChange={(next) => update({ cep: formatCep(next) })}
        error={errors.cep}
        placeholder="00000-000"
        inputMode="numeric"
        maxLength={9}
      />
      <Field
        label="Rua"
        value={value.street}
        onChange={(next) => update({ street: next })}
        error={errors.street}
        placeholder="Nome da rua"
      />
      <Field
        label="Número"
        value={value.number}
        onChange={(next) => update({ number: next })}
        error={errors.number}
        placeholder="123"
        inputMode="numeric"
      />
      <Field
        label="Complemento (opcional)"
        value={value.complement}
        onChange={(next) => update({ complement: next })}
        placeholder="Apto, bloco, sala"
      />
      <Field
        label="Ponto de referência (opcional)"
        value={value.referencePoint}
        onChange={(next) => update({ referencePoint: next })}
        placeholder="Próximo a"
      />

      <div className="ck-row" style={{ marginTop: 21, alignItems: 'center' }}>
        <div>
          <p style={{ fontWeight: 600, fontSize: 14 }}>Endereço principal</p>
          <p className="ck-muted" style={{ fontSize: 12 }}>
            Usar este endereço nas próximas compras
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={value.mainAddress}
          aria-label="Endereço principal"
          className={`ck-button small ${value.mainAddress ? 'primary' : 'outline'}`}
          onClick={() => update({ mainAddress: !value.mainAddress })}
        >
          {value.mainAddress ? 'Sim' : 'Não'}
        </button>
      </div>
    </section>
  );
}

export function CustomerFields({
  value,
  onChange,
  errors = {},
}: {
  value: CheckoutCustomer;
  onChange: (next: CheckoutCustomer) => void;
  errors?: FieldErrors;
}) {
  const update = (patch: Partial<CheckoutCustomer>) => onChange({ ...value, ...patch });

  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Seus dados</h2>

      <Field
        label="Nome completo"
        value={value.fullName}
        onChange={(next) => update({ fullName: next })}
        error={errors.fullName}
        placeholder="Digite seu nome completo"
      />
      <Field
        label="CPF"
        value={value.cpf}
        onChange={(next) => update({ cpf: formatCpf(next) })}
        error={errors.cpf}
        placeholder="000.000.000-00"
        inputMode="numeric"
        maxLength={14}
      />
    </section>
  );
}

export function CouponField({
  value,
  onChange,
  onApply,
  message,
  applied,
}: {
  value: string;
  onChange: (value: string) => void;
  onApply: () => void;
  message?: string;
  applied?: boolean;
}) {
  return (
    <section className="ck-card">
      <h2 className="ck-section-title">Cupom de desconto</h2>
      <div className="ck-row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <Field
            label="Código"
            value={value}
            onChange={onChange}
            placeholder="Ex.: PROMO30"
            hint="Cupom de teste: PROMO30"
          />
        </div>
        <button type="button" className="ck-button outline" onClick={onApply}>
          Aplicar
        </button>
      </div>
      {message && (
        <p
          className={applied ? 'ck-tag success' : 'ck-field-error'}
          style={{ marginTop: 12 }}
          role="status"
        >
          {message}
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ações de cada etapa                                                  */
/* ------------------------------------------------------------------ */

export function StepActions({
  primaryLabel,
  onPrimary,
  onBack,
  backLabel = 'Voltar',
  disabled,
  loading,
  loadingLabel = 'Enviando…',
  hint,
}: {
  primaryLabel: string;
  onPrimary: () => void;
  onBack?: () => void;
  backLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  hint?: string;
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
      {onBack && (
        <button type="button" className="ck-button outline" onClick={onBack} disabled={loading}>
          {backLabel}
        </button>
      )}
      <button
        type="button"
        className="ck-button primary"
        style={{ flex: '1 1 220px' }}
        onClick={onPrimary}
        disabled={disabled || loading}
      >
        {loading ? (
          <>
            <Loader2 size={18} aria-hidden="true" /> {loadingLabel}
          </>
        ) : (
          primaryLabel
        )}
      </button>
      {hint && (
        <p className="ck-muted" style={{ fontSize: 12, width: '100%' }}>
          {hint}
        </p>
      )}
    </div>
  );
}
