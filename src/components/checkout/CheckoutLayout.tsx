import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import '@/styles/checkout-base.css';

/** Uma etapa da barra de progresso do checkout. */
export type CheckoutStepItem = {
  id: string;
  label: string;
};

type CheckoutLayoutProps = {
  /** Etapas na ordem em que aparecem. */
  steps: CheckoutStepItem[];
  /** Índice da etapa atual (começa em 0). */
  current: number;
  /** Título da tela atual. */
  title: string;
  /** Conteúdo principal da etapa. */
  children: ReactNode;
  /** Coluna lateral (resumo do pedido). Opcional. */
  aside?: ReactNode;
  /** Ação de voltar. Quando informada, mostra o botão no topo do conteúdo. */
  back?: { label: string; onClick: () => void };
};

/**
 * Estrutura visual do checkout: cabeçalho, etapas, conteúdo, coluna de resumo e rodapé.
 * Usa apenas as classes de src/styles/checkout-base.css, que reaproveitam os tokens
 * de cor, tipografia, borda e espaçamento do site principal.
 */
export function CheckoutLayout({
  steps,
  current,
  title,
  children,
  aside,
  back,
}: CheckoutLayoutProps) {
  return (
    <div className="ck-page">
      <header className="ck-header">
        <div className="ck-header-inner">
          <a className="ck-brand" href="/" aria-label="Início da loja">
            <span>o</span>
            <span>l</span>
            <span>x</span>
          </a>
          <span className="ck-header-caption">Checkout</span>
        </div>
      </header>

      <nav className="ck-steps" aria-label="Etapas do checkout">
        <ol className="ck-steps-list">
          {steps.map((step, index) => {
            const state =
              index < current ? 'done' : index === current ? 'current' : 'upcoming';
            return (
              <li
                key={step.id}
                className={`ck-step ${state}`}
                aria-current={state === 'current' ? 'step' : undefined}
              >
                <span className="ck-step-dot">{index + 1}</span>
                <span className="ck-step-label">{step.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      <main className="ck-main">
        <div className="ck-content">
          {back && (
            <div>
              <button className="ck-link" onClick={back.onClick}>
                <ChevronLeft size={16} style={{ verticalAlign: 'text-bottom' }} /> {back.label}
              </button>
            </div>
          )}
          <h1 className="ck-title">{title}</h1>
          {children}
        </div>
        {aside && <aside className="ck-aside">{aside}</aside>}
      </main>

      <footer className="ck-footer">
        <p>Não é o site oficial da OLX e não oferece sua garantia.</p>
      </footer>
    </div>
  );
}
