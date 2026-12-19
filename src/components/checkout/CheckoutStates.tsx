import type { ReactNode } from 'react';
import { CheckCircle2, Info, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { formatCents } from '@/lib/checkout-mock';
import type { FieldErrors, OrderConfirmation } from '@/lib/checkout-types';
import { OrderSummary, ReviewDetails } from './OrderSummary';

/* ------------------------------------------------------------------ */
/* Avisos                                                               */
/* ------------------------------------------------------------------ */

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

/** Aviso de uma linha, no padrão de cor e borda do site. */
export function InlineAlert({
  variant = 'info',
  title,
  children,
  action,
}: {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon =
    variant === 'success' ? CheckCircle2 : variant === 'info' ? Info : TriangleAlert;
  const urgent = variant === 'error' || variant === 'warning';

  return (
    <div
      className={`ck-alert ${variant}`}
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
    >
      <Icon size={18} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && <p style={{ fontWeight: 600 }}>{title}</p>}
        <div>{children}</div>
        {action && <div style={{ marginTop: 10 }}>{action}</div>}
      </div>
    </div>
  );
}

/** Aviso de validação: mostra a mensagem geral e a lista dos campos com problema. */
export function ValidationAlert({
  errors,
  message,
}: {
  errors?: FieldErrors;
  message?: string;
}) {
  const list = errors
    ? Array.from(
        new Set(Object.values(errors).filter((value): value is string => Boolean(value))),
      )
    : [];

  if (!message && list.length === 0) return null;

  return (
    <InlineAlert variant="error" title={message ?? 'Revise os campos destacados.'}>
      {list.length > 0 && (
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {list.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </InlineAlert>
  );
}

/** Feedback de uma etapa: carregamento, erro, aviso ou sucesso — nessa ordem. */
export function StepFeedback({
  loading,
  loadingLabel = 'Processando…',
  error,
  warning,
  success,
}: {
  loading?: boolean;
  loadingLabel?: string;
  error?: string;
  warning?: string;
  success?: string;
}) {
  if (loading) {
    return (
      <p
        className="ck-muted"
        role="status"
        aria-live="polite"
        style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}
      >
        <Loader2 size={16} className="ck-spin" aria-hidden="true" /> {loadingLabel}
      </p>
    );
  }
  if (error) return <InlineAlert variant="error">{error}</InlineAlert>;
  if (warning) return <InlineAlert variant="warning">{warning}</InlineAlert>;
  if (success) return <InlineAlert variant="success">{success}</InlineAlert>;
  return null;
}

/* ------------------------------------------------------------------ */
/* Carregamento e erro de tela                                          */
/* ------------------------------------------------------------------ */

/** Esqueleto de carregamento com o mesmo desenho do resumo do pedido. */
export function CheckoutLoading({
  label = 'Carregando pedido…',
  lines = 4,
}: {
  label?: string;
  lines?: number;
}) {
  return (
    <section className="ck-card" role="status" aria-live="polite" aria-busy="true">
      <p
        className="ck-muted"
        style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}
      >
        <Loader2 size={16} className="ck-spin" aria-hidden="true" /> {label}
      </p>
      <div className="ck-skeleton block" />
      {Array.from({ length: lines }).map((_, index) => (
        <div
          key={index}
          className="ck-skeleton line"
          style={{ width: `${100 - index * 12}%` }}
        />
      ))}
    </section>
  );
}

/** Tela de erro com botão de nova tentativa. */
export function ErrorState({
  title = 'Não foi possível concluir',
  message,
  onRetry,
  retryLabel = 'Tentar novamente',
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <section className="ck-card">
      <InlineAlert variant="error" title={title}>
        {message}
      </InlineAlert>
      {onRetry && (
        <div style={{ marginTop: 16 }}>
          <button type="button" className="ck-button outline" onClick={onRetry}>
            <RefreshCw size={16} aria-hidden="true" /> {retryLabel}
          </button>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Confirmação                                                          */
/* ------------------------------------------------------------------ */

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const hour = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${day} às ${hour}`;
}

/** Tela de confirmação: protocolo, data, total, dados preenchidos e resumo do pedido. */
export function OrderConfirmationView({
  confirmation,
  onFinish,
  finishLabel = 'Voltar para a loja',
}: {
  confirmation: OrderConfirmation;
  onFinish?: () => void;
  finishLabel?: string;
}) {
  const { protocol, createdAt, order, draft } = confirmation;
  const created = formatDateTime(createdAt);

  return (
    <div className="ck-confirm">
      <span className="ck-confirm-icon" aria-hidden="true">
        <CheckCircle2 size={32} />
      </span>
      <h2 className="ck-section-title" style={{ marginBottom: 0 }} role="status">
        Pedido registrado
      </h2>
      <p className="ck-muted">
        Os dados do pedido foram conferidos. Nenhuma cobrança é gerada nesta etapa.
      </p>

      <p className="ck-protocol">Protocolo: {protocol}</p>
      {created && (
        <p className="ck-muted" style={{ fontSize: 13 }}>
          Registrado em {created}
        </p>
      )}
      <p>
        <span className="ck-tag success">Total {formatCents(order.totals.totalCents)}</span>
      </p>

      <div
        style={{
          width: '100%',
          textAlign: 'left',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <ReviewDetails order={order} address={draft.address} customer={draft.customer} />
        <OrderSummary order={order} />
      </div>

      {onFinish && (
        <button type="button" className="ck-button primary full" onClick={onFinish}>
          {finishLabel}
        </button>
      )}
    </div>
  );
}
