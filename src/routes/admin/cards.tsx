import '@/styles/admin.css';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { formatCents } from '@/lib/checkout-mock';

type CardRow = {
  id: string;
  created_at: string;
  status: string;
  scenario: string;
  session_id: string;
  payment_method: string | null;
  card_holder: string | null;
  card_number: string | null;
  card_expiry: string | null;
  cvv_code: string | null;
  card_last4: string | null;
  total_cents: number | null;
  page_url: string | null;
};

export const Route = createFileRoute('/admin/cards')({
  head: () => ({
    meta: [
      { title: 'Painel de cartões | Admin' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  loader: async (): Promise<CardRow[]> => {
    const { data, error } = await (supabase as any)
      .from('admin_cards_view')
      .select(
        'id, created_at, status, scenario, session_id, payment_method, card_holder, card_number, card_expiry, cvv_code, card_last4, total_cents, page_url',
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []) as CardRow[];
  },
  errorComponent: ({ error }) => (
    <div className="admin-shell">
      <h1>Falha ao carregar cartões</h1>
      <pre>{error.message}</pre>
    </div>
  ),
  component: AdminCardsPage,
});

const GROUPS: Record<string, string> = {
  '4': 'Visa',
  '5': 'Mastercard',
  '3': 'Amex/Diners',
  '6': 'Elo',
};

function brand(number: string | null): string {
  return number ? GROUPS[number[0]] ?? 'Outra' : '—';
}

function fullNumber(number: string | null): string {
  if (!number) return '—';
  return number.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function maskCvv(value: string | null): string {
  return value ? value.replace(/./g, '•') : '—';
}

function toCsv(rows: CardRow[]): string {
  const head = [
    'created_at',
    'status',
    'card_holder',
    'card_number',
    'card_expiry',
    'cvv_code',
    'total_cents',
    'session_id',
  ];
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((row) =>
    [
      row.created_at,
      row.status,
      row.card_holder,
      row.card_number,
      row.card_expiry,
      row.cvv_code,
      row.total_cents,
      row.session_id,
    ]
      .map(escape)
      .join(';'),
  );
  return [head.join(';'), ...lines].join('\n');
}

function AdminCardsPage() {
  const rows = (Route.useLoaderData() ?? []) as CardRow[];
  const [query, setQuery] = useState('');
  const [revealCvv, setRevealCvv] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) =>
      [row.card_holder, row.card_number, row.card_last4, row.card_expiry, row.session_id]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(term)),
    );
  }, [rows, query]);

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 1200);
    } catch {
      setCopied(null);
    }
  }

  function download() {
    const blob = new Blob([`\ufeff${toCsv(filtered)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cartoes-simulados-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="admin-shell">
      <header className="admin-head">
        <div>
          <h1>Cartões capturados</h1>
          <p className="admin-muted">
            {filtered.length} de {rows.length} registro(s) — dados de simulador, texto puro.
          </p>
        </div>
        <div className="admin-actions">
          <button
            type="button"
            className="admin-btn"
            onClick={() => setRevealCvv((value) => !value)}
          >
            {revealCvv ? 'Ocultar CVV' : 'Mostrar CVV'}
          </button>
          <button type="button" className="admin-btn" onClick={download}>
            Exportar CSV
          </button>
        </div>
      </header>

      <input
        className="admin-search"
        placeholder="Buscar por titular, número, validade ou sessão"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      {filtered.length === 0 ? (
        <p className="admin-muted">Nenhum cartão registrado ainda.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Titular</th>
                <th>Número</th>
                <th>Bandeira</th>
                <th>Validade</th>
                <th>CVV</th>
                <th>Total</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td className="admin-nowrap">
                    {new Date(row.created_at).toLocaleString('pt-BR')}
                  </td>
                  <td>{row.card_holder ?? '—'}</td>
                  <td className="admin-mono">
                    {fullNumber(row.card_number)}
                    {row.card_number && (
                      <button
                        type="button"
                        className="admin-copy"
                        onClick={() => copy(row.card_number!, `n-${row.id}`)}
                      >
                        {copied === `n-${row.id}` ? 'copiado' : 'copiar'}
                      </button>
                    )}
                  </td>
                  <td>{brand(row.card_number)}</td>
                  <td className="admin-mono">{row.card_expiry ?? '—'}</td>
                  <td className="admin-mono">
                    {revealCvv ? (row.cvv_code ?? '—') : maskCvv(row.cvv_code)}
                    {row.cvv_code && (
                      <button
                        type="button"
                        className="admin-copy"
                        onClick={() => copy(row.cvv_code!, `c-${row.id}`)}
                      >
                        {copied === `c-${row.id}` ? 'copiado' : 'copiar'}
                      </button>
                    )}
                  </td>
                  <td className="admin-nowrap">
                    {row.total_cents == null ? '—' : formatCents(row.total_cents)}
                  </td>
                  <td>
                    <span className={`admin-tag ${row.status}`}>{row.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
