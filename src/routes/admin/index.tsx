import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  emptyForm,
  formToPayload,
  formatBRL,
  productToForm,
  slugify,
  type ProductForm,
  type ProductPayload,
  type ProductRow,
} from '@/lib/products';

export const Route = createFileRoute('/admin/')({
  head: () => ({
    meta: [
      { title: 'Painel administrativo' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: AdminArea,
});

// O client do projeto ainda não tem os tipos gerados das tabelas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type RoleCheck =
  | { ok: true; admin: boolean; roles: string[] }
  | { ok: false; detail: string };

type Message = { type: 'success' | 'error'; text: string };

/** Nenhuma chamada ao Supabase pode ficar pendurada para sempre. */
function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`tempo limite de ${Math.round(ms / 1000)}s excedido (${label})`));
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function checkAdminRole(userId: string): Promise<RoleCheck> {
  const { data, error } = await withTimeout(
    db.from('user_roles').select('role').eq('user_id', userId),
    10000,
    'leitura de public.user_roles',
  );
  if (error) {
    return { ok: false, detail: [error.code, error.message].filter(Boolean).join(' — ') };
  }
  const roles = (data ?? []).map((row: { role: unknown }) => String(row.role));
  return { ok: true, admin: roles.includes('admin'), roles };
}

/**
 * Logo após o login a sessão pode demorar alguns instantes para aparecer no
 * armazenamento do navegador. Ler uma única vez podia devolver "sem sessão" e
 * jogar o admin de volta para a tela de login em laço.
 */
async function readSession(): Promise<{
  session: { user: { id: string; email?: string } } | null;
  error: unknown;
}> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const { data, error } = await withTimeout(
        supabase.auth.getSession(),
        8000,
        'leitura da sessão',
      );
      if (error) throw error;
      if (data.session) return { session: data.session, error: null };
      if (attempt < 3) await delay(400);
    } catch (err) {
      lastError = err;
      break;
    }
  }
  return { session: null, error: lastError };
}

function describe(err: unknown): string {
  if (!err) return 'erro desconhecido';
  if (typeof err === 'string') return err;
  const e = err as { code?: string; message?: string; status?: number };
  return (
    [e.code, e.status ? `HTTP ${e.status}` : '', e.message].filter(Boolean).join(' — ') ||
    'erro desconhecido'
  );
}

// A coluna slug só existirá depois da migration complementar autorizada pelo cliente.
function isMissingSlugColumn(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  const text = `${e?.code ?? ''} ${e?.message ?? ''}`.toLowerCase();
  return text.includes('slug') && (text.includes('column') || text.includes('schema') || text.includes('pgrst204'));
}

const fieldClass =
  'w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring';

function AdminArea() {
  const navigate = useNavigate();
  const [state, setState] = useState<'loading' | 'admin' | 'denied'>('loading');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const denied = useRef(false);

  useEffect(() => {
    let active = true;

    async function verify(userId: string | undefined, userEmail: string | undefined) {
      if (!userId) {
        if (active) navigate({ to: '/admin/login', replace: true });
        return;
      }
      let check: RoleCheck;
      try {
        check = await checkAdminRole(userId);
      } catch (err) {
        if (!active) return;
        denied.current = true;
        try {
          await supabase.auth.signOut();
        } catch {
          // limpeza: não pode travar a tela
        }
        if (active) {
          setReason(`Não foi possível ler public.user_roles: ${describe(err)}`);
          setState('denied');
        }
        return;
      }
      if (!active) return;
      if (!check.ok) {
        denied.current = true;
        try {
          await supabase.auth.signOut();
        } catch {
          // limpeza: não pode travar a tela
        }
        if (active) {
          setReason(`Falha ao ler public.user_roles: ${check.detail}`);
          setState('denied');
        }
        return;
      }
      if (!check.admin) {
        denied.current = true;
        try {
          await supabase.auth.signOut();
        } catch {
          // limpeza: não pode travar a tela
        }
        if (active) {
          const found = check.roles.length ? check.roles.join(', ') : 'nenhum papel cadastrado';
          setReason(`Esta conta não tem role = 'admin' (papéis encontrados: ${found}).`);
          setState('denied');
        }
        return;
      }
      setEmail(userEmail ?? '');
      setState('admin');
    }

    // Antes esta promessa não tinha tratamento de erro: qualquer falha deixava a
    // tela presa em "Verificando permissões…" para sempre.
    (async () => {
      const { session, error } = await readSession();
      if (!active) return;
      if (error) {
        setReason(`Não foi possível verificar a sessão: ${describe(error)}`);
        setState('denied');
        return;
      }
      await verify(session?.user?.id, session?.user?.email);
    })();

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (denied.current) return;
      // A consulta ao banco sai do callback: aguardar dentro dele pode travar a
      // tela em "Verificando permissões…" depois de um login válido.
      setTimeout(() => {
        if (!session) {
          navigate({ to: '/admin/login', replace: true });
          return;
        }
        verify(session.user.id, session.user.email);
      }, 0);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [navigate]);

  async function handleLogout() {
    try {
      await withTimeout(supabase.auth.signOut(), 5000, 'encerrar sessão');
    } catch {
      // mesmo sem resposta do servidor, a tela volta ao login
    }
    navigate({ to: '/admin/login', replace: true });
  }

  if (state === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Verificando permissões…</p>
      </main>
    );
  }

  if (state === 'denied') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <section className="w-full max-w-sm space-y-4 rounded-lg border border-input bg-card p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-foreground">Acesso negado</h1>
          <p className="text-sm text-muted-foreground">
            Esta conta não possui permissão de administrador.
          </p>
          {reason && (
            <p role="alert" className="text-sm text-destructive">
              {reason}
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate({ to: '/admin/login', replace: true })}
            className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao login
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-input pb-4">
          <div>
            <h1 className="text-xl font-semibold text-foreground">Painel administrativo</h1>
            <p className="text-sm text-muted-foreground">{email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Sair
          </button>
        </header>
        <ProductsPanel />
      </div>
    </main>
  );
}

function ProductsPanel() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<Message | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await withTimeout(
        db
          .from('products')
          .select('*')
          .order('display_order', { ascending: true })
          .order('created_at', { ascending: false }),
        15000,
        'listagem de produtos',
      );
      if (error) {
        setMessage({ type: 'error', text: `Não foi possível carregar os produtos: ${describe(error)}` });
        setProducts([]);
        return;
      }
      setProducts((data ?? []) as ProductRow[]);
    } catch (err) {
      setMessage({ type: 'error', text: `Não foi possível carregar os produtos: ${describe(err)}` });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
    setMessage(null);
  }

  function openEdit(product: ProductRow) {
    setEditingId(product.id);
    setForm(productToForm(product));
    setShowForm(true);
    setMessage(null);
  }

  function update<K extends keyof ProductForm>(key: K, value: ProductForm[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      // Slug provisório: só é sugerido enquanto o produto não foi publicado e não há slug salvo.
      if (key === 'title' && !current.slug && !current.active) {
        next.slug = slugify(String(value));
      }
      return next;
    });
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setMessage(null);

    const current = products.find((item) => item.id === editingId);
    const built = formToPayload(form, current?.published_at ?? null);
    if ('error' in built) {
      setMessage({ type: 'error', text: built.error });
      return;
    }

    setSaving(true);
    try {
      let slugSaved = true;
      let payload: ProductPayload = built.payload;
      let result = editingId
        ? await db.from('products').update(payload).eq('id', editingId).select().single()
        : await db.from('products').insert(payload).select().single();

      if (result.error && isMissingSlugColumn(result.error)) {
        // Sem a coluna slug o produto é salvo normalmente, apenas sem o slug.
        slugSaved = false;
        const { slug: _slug, ...rest } = payload as Record<string, unknown>;
        payload = rest;
        result = editingId
          ? await db.from('products').update(payload).eq('id', editingId).select().single()
          : await db.from('products').insert(payload).select().single();
      }

      if (result.error) {
        setMessage({
          type: 'error',
          text: `Não foi possível salvar o produto: ${describe(result.error)}`,
        });
        return;
      }

      setShowForm(false);
      setEditingId(null);
      setMessage({
        type: 'success',
        text: slugSaved
          ? 'Produto salvo com sucesso.'
          : 'Produto salvo com sucesso. O slug não foi gravado porque a coluna slug ainda não existe em public.products.',
      });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: `Não foi possível salvar o produto: ${describe(err)}` });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(product: ProductRow) {
    if (busyId) return;
    setBusyId(product.id);
    setMessage(null);
    try {
      const nextActive = !product.active;
      const { error } = await db
        .from('products')
        .update({
          active: nextActive,
          published_at: nextActive ? (product.published_at ?? new Date().toISOString()) : null,
        })
        .eq('id', product.id);
      if (error) {
        setMessage({ type: 'error', text: `Não foi possível alterar a publicação: ${describe(error)}` });
        return;
      }
      setMessage({
        type: 'success',
        text: nextActive ? 'Produto publicado.' : 'Produto despublicado.',
      });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: `Não foi possível alterar a publicação: ${describe(err)}` });
    } finally {
      setBusyId(null);
    }
  }

  async function removeProduct(product: ProductRow) {
    if (busyId) return;
    setBusyId(product.id);
    setMessage(null);
    try {
      const { error } = await db.from('products').delete().eq('id', product.id);
      if (error) {
        setMessage({ type: 'error', text: `Não foi possível excluir o produto: ${describe(error)}` });
        return;
      }
      setConfirmDeleteId(null);
      if (editingId === product.id) {
        setShowForm(false);
        setEditingId(null);
      }
      setMessage({ type: 'success', text: 'Produto excluído.' });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: `Não foi possível excluir o produto: ${describe(err)}` });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-input bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Produtos</h2>
          <p className="text-sm text-muted-foreground">
            {loading ? 'Carregando…' : `${products.length} produto(s) cadastrado(s)`}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Novo produto
        </button>
      </div>

      {message && (
        <p
          role="alert"
          className={`text-sm ${message.type === 'error' ? 'text-destructive' : 'text-foreground'}`}
        >
          {message.text}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleSave} noValidate className="space-y-4 rounded-md border border-input p-4">
          <h3 className="text-base font-semibold text-foreground">
            {editingId ? 'Editar produto' : 'Novo produto'}
          </h3>

          <label className="block space-y-1 text-sm text-foreground">
            <span>Nome do produto</span>
            <input
              className={fieldClass}
              value={form.title}
              onChange={(e) => update('title', e.target.value)}
            />
          </label>

          <label className="block space-y-1 text-sm text-foreground">
            <span>Subtítulo</span>
            <input
              className={fieldClass}
              value={form.subtitle}
              onChange={(e) => update('subtitle', e.target.value)}
            />
          </label>

          <label className="block space-y-1 text-sm text-foreground">
            <span>Descrição completa</span>
            <textarea
              className={fieldClass}
              rows={4}
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block space-y-1 text-sm text-foreground">
              <span>Preço original (R$)</span>
              <input
                className={fieldClass}
                inputMode="decimal"
                value={form.price}
                onChange={(e) => update('price', e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-sm text-foreground">
              <span>Preço promocional (R$)</span>
              <input
                className={fieldClass}
                inputMode="decimal"
                value={form.promoPrice}
                onChange={(e) => update('promoPrice', e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-sm text-foreground">
              <span>Desconto (%)</span>
              <input
                className={fieldClass}
                inputMode="numeric"
                value={form.discountPercent}
                onChange={(e) => update('discountPercent', e.target.value)}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1 text-sm text-foreground">
              <span>Categoria</span>
              <input
                className={fieldClass}
                value={form.category}
                onChange={(e) => update('category', e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-sm text-foreground">
              <span>Tags (separadas por vírgula)</span>
              <input
                className={fieldClass}
                value={form.tags}
                onChange={(e) => update('tags', e.target.value)}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1 text-sm text-foreground">
              <span>Quantidade em estoque</span>
              <input
                className={fieldClass}
                inputMode="numeric"
                value={form.stock}
                onChange={(e) => update('stock', e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-sm text-foreground">
              <span>Ordem de exibição</span>
              <input
                className={fieldClass}
                inputMode="numeric"
                value={form.displayOrder}
                onChange={(e) => update('displayOrder', e.target.value)}
              />
            </label>
          </div>

          <label className="block space-y-1 text-sm text-foreground">
            <span>Slug (endereço futuro do produto)</span>
            <input
              className={fieldClass}
              value={form.slug}
              onChange={(e) => update('slug', e.target.value)}
            />
            <span className="text-xs text-muted-foreground">
              Gerado a partir do nome deste produto. Depois de publicado, não muda.
            </span>
          </label>

          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={form.available}
              onChange={(e) => update('available', e.target.checked)}
            />
            <span>Disponível para venda</span>
          </label>

          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => update('active', e.target.checked)}
            />
            <span>Publicado</span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? 'Salvando…' : 'Salvar produto'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              className="rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando produtos…</p>
      ) : products.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum produto cadastrado ainda.</p>
      ) : (
        <ul className="space-y-3">
          {products.map((product) => (
            <li key={product.id} className="rounded-md border border-input p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-base font-medium text-foreground">{product.title}</p>
                  {product.subtitle && (
                    <p className="text-sm text-muted-foreground">{product.subtitle}</p>
                  )}
                  <p className="text-sm text-foreground">
                    {product.promo_price_cents != null ? (
                      <>
                        <span className="font-medium">{formatBRL(product.promo_price_cents)}</span>{' '}
                        <span className="text-muted-foreground line-through">
                          {formatBRL(product.price_cents)}
                        </span>
                      </>
                    ) : (
                      <span className="font-medium">{formatBRL(product.price_cents)}</span>
                    )}
                    {' · '}Estoque: {product.stock}
                    {product.category ? ` · ${product.category}` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {product.active ? 'Publicado' : 'Rascunho'} ·{' '}
                    {product.available ? 'Disponível' : 'Indisponível'}
                    {product.slug ? ` · /produto/${product.slug}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(product)}
                    className="rounded-md border border-input px-3 py-1 text-sm text-foreground transition-colors hover:bg-accent"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={busyId === product.id}
                    onClick={() => toggleActive(product)}
                    className="rounded-md border border-input px-3 py-1 text-sm text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                  >
                    {product.active ? 'Despublicar' : 'Publicar'}
                  </button>
                  {confirmDeleteId === product.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === product.id}
                        onClick={() => removeProduct(product)}
                        className="rounded-md bg-destructive px-3 py-1 text-sm text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:opacity-50"
                      >
                        Confirmar exclusão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md border border-input px-3 py-1 text-sm text-foreground transition-colors hover:bg-accent"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(product.id)}
                      className="rounded-md border border-input px-3 py-1 text-sm text-destructive transition-colors hover:bg-accent"
                    >
                      Excluir
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
