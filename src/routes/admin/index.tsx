import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  emptyForm,
  formToPayload,
  formatBRL,
  nextUniqueSlug,
  productPath,
  productToForm,
  slugify,
  type ProductForm,
  type ProductImageRow,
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
  // No máximo 2 leituras curtas de 4s: antes, leituras mais longas somavam dezenas de
  // segundos na fila da trava de autenticação antes de decidir.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const { data, error } = await withTimeout(
        supabase.auth.getSession(),
        4000,
        'leitura da sessão',
      );
      if (error) throw error;
      if (data.session) return { session: data.session, error: null };
      if (attempt < 2) await delay(150);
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

type PendingImage = { id: string; file: File; previewUrl: string };

const smallButton =
  'rounded-md border border-input px-2 py-1 text-xs text-foreground transition-colors hover:bg-accent disabled:opacity-50';

function makeImageId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function storagePathFromUrl(url: string): string | null {
  const marker = '/loja-imagens/';
  const index = url.indexOf(marker);
  if (index < 0) return null;
  const path = url.slice(index + marker.length);
  return path ? decodeURIComponent(path) : null;
}

/** Envia o arquivo para o bucket loja-imagens e registra a linha em public.product_images. */
async function uploadProductImage(
  productId: string,
  file: File,
  position: number,
  isMain: boolean,
) {
  const extension =
    (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `produtos/${productId}/${makeImageId()}.${extension}`;

  const { error: uploadError } = await withTimeout(
    supabase.storage.from('loja-imagens').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    }),
    30000,
    'upload para o bucket loja-imagens',
  );
  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('loja-imagens').getPublicUrl(path);
  const url = data.publicUrl;

  const { error: insertError } = await withTimeout(
    db.from('product_images').insert({
      product_id: productId,
      url,
      alt_text: file.name,
      position,
      is_main: isMain,
    }),
    15000,
    'gravação em public.product_images',
  );
  if (insertError) throw insertError;

  if (isMain) {
    const { error: productError } = await withTimeout(
      db.from('products').update({ main_image_url: url }).eq('id', productId),
      15000,
      'atualização da imagem principal do produto',
    );
    if (productError) throw productError;
  }

  return url;
}

function isDuplicateSlugError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; details?: string } | null;
  const text = `${e?.code ?? ''} ${e?.message ?? ''} ${e?.details ?? ''}`.toLowerCase();
  return (
    text.includes('23505') ||
    (text.includes('slug') && (text.includes('duplicate') || text.includes('unique')))
  );
}

function productLink(slug: string): string {
  if (typeof window === 'undefined') return productPath(slug);
  return `${window.location.origin}${productPath(slug)}`;
}

export function AdminArea() {
  const navigate = useNavigate();
  const [state, setState] = useState<'loading' | 'admin' | 'denied'>('loading');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const denied = useRef(false);
  // Usuário já validado nesta tela: evita consultar public.user_roles de novo a cada
  // evento de sessão logo após o login.
  const verifiedUser = useRef<string | null>(null);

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
      verifiedUser.current = userId;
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

    let lastEventUser: string | null = null;
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (denied.current) return;
      // Só reage a mudanças reais de sessão: renovações de token e eventos repetidos
      // disparavam uma nova consulta a public.user_roles a cada ciclo.
      if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT' && event !== 'USER_UPDATED') return;
      setTimeout(() => {
        if (!session) {
          lastEventUser = null;
          navigate({ to: '/admin/login', replace: true });
          return;
        }
        if (lastEventUser === session.user.id || verifiedUser.current === session.user.id) return;
        lastEventUser = session.user.id;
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

function ProductImagesField({
  productId,
  pending,
  setPending,
  onMessage,
}: {
  productId: string | null;
  pending: PendingImage[];
  setPending: React.Dispatch<React.SetStateAction<PendingImage[]>>;
  onMessage: (message: Message) => void;
}) {
  const [images, setImages] = useState<ProductImageRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const loadImages = useCallback(async () => {
    if (!productId) {
      setImages([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await withTimeout(
        db
          .from('product_images')
          .select('*')
          .eq('product_id', productId)
          .order('position', { ascending: true })
          .order('created_at', { ascending: true }),
        15000,
        'leitura de public.product_images',
      );
      if (error) {
        setLocalError(`Não foi possível carregar as imagens: ${describe(error)}`);
        setImages([]);
        return;
      }
      setImages((data ?? []) as ProductImageRow[]);
    } catch (err) {
      setLocalError(`Não foi possível carregar as imagens: ${describe(err)}`);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  const total = images.length + pending.length;
  const remaining = Math.max(0, 10 - total);

  async function uploadNow(files: File[]) {
    if (!productId) return;
    setBusy(true);
    setLocalError('');
    let uploaded = 0;
    try {
      let position = images.length;
      const hasMain = images.some((image) => image.is_main);
      for (const file of files) {
        await uploadProductImage(productId, file, position, !hasMain && uploaded === 0);
        position += 1;
        uploaded += 1;
      }
      onMessage({
        type: 'success',
        text: uploaded === 1 ? 'Imagem enviada.' : `${uploaded} imagens enviadas.`,
      });
    } catch (err) {
      setLocalError(
        uploaded > 0
          ? `${uploaded} imagem(ns) enviada(s); a próxima falhou: ${describe(err)}`
          : `Não foi possível enviar a imagem: ${describe(err)}`,
      );
    } finally {
      await loadImages();
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setLocalError('');
    const files = Array.from(fileList);
    const onlyImages = files.filter((file) => file.type.startsWith('image/'));
    if (onlyImages.length !== files.length) {
      setLocalError('Apenas arquivos de imagem são aceitos.');
      return;
    }
    if (onlyImages.length > remaining) {
      setLocalError(
        `Limite de 10 imagens por produto: você ainda pode enviar ${remaining} imagem(ns).`,
      );
      return;
    }
    if (productId) {
      void uploadNow(onlyImages);
      return;
    }
    setPending((current) => [
      ...current,
      ...onlyImages.map((file) => ({
        id: makeImageId(),
        file,
        previewUrl: URL.createObjectURL(file),
      })),
    ]);
    if (inputRef.current) inputRef.current.value = '';
  }

  function removePending(id: string) {
    setPending((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((item) => item.id !== id);
    });
  }

  function movePending(id: string, direction: -1 | 1) {
    setPending((current) => {
      const index = current.findIndex((item) => item.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  async function deleteImage(image: ProductImageRow) {
    if (busy) return;
    setBusy(true);
    setLocalError('');
    try {
      const { error } = await withTimeout(
        db.from('product_images').delete().eq('id', image.id),
        15000,
        'exclusão em public.product_images',
      );
      if (error) throw error;
      const path = storagePathFromUrl(image.url);
      if (path) {
        try {
          await supabase.storage.from('loja-imagens').remove([path]);
        } catch {
          // arquivo órfão no bucket não pode impedir a exclusão da imagem
        }
      }
      onMessage({ type: 'success', text: 'Imagem excluída.' });
    } catch (err) {
      setLocalError(`Não foi possível excluir a imagem: ${describe(err)}`);
    } finally {
      await loadImages();
      setBusy(false);
    }
  }

  async function setMainImage(image: ProductImageRow) {
    if (busy || !productId || image.is_main) return;
    setBusy(true);
    setLocalError('');
    try {
      const { error: clearError } = await withTimeout(
        db.from('product_images').update({ is_main: false }).eq('product_id', productId),
        15000,
        'atualização de public.product_images',
      );
      if (clearError) throw clearError;
      const { error: mainError } = await withTimeout(
        db.from('product_images').update({ is_main: true }).eq('id', image.id),
        15000,
        'atualização de public.product_images',
      );
      if (mainError) throw mainError;
      const { error: productError } = await withTimeout(
        db.from('products').update({ main_image_url: image.url }).eq('id', productId),
        15000,
        'atualização da imagem principal do produto',
      );
      if (productError) throw productError;
      onMessage({ type: 'success', text: 'Imagem principal definida.' });
    } catch (err) {
      setLocalError(`Não foi possível definir a imagem principal: ${describe(err)}`);
    } finally {
      await loadImages();
      setBusy(false);
    }
  }

  async function moveImage(image: ProductImageRow, direction: -1 | 1) {
    if (busy) return;
    const index = images.findIndex((item) => item.id === image.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= images.length) return;
    setBusy(true);
    setLocalError('');
    try {
      const ordered = [...images];
      const [moved] = ordered.splice(index, 1);
      ordered.splice(target, 0, moved);
      for (let position = 0; position < ordered.length; position += 1) {
        if (ordered[position].position === position) continue;
        const { error } = await withTimeout(
          db.from('product_images').update({ position }).eq('id', ordered[position].id),
          15000,
          'reordenação em public.product_images',
        );
        if (error) throw error;
      }
    } catch (err) {
      setLocalError(`Não foi possível alterar a ordem das imagens: ${describe(err)}`);
    } finally {
      await loadImages();
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border border-input p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-foreground">Imagens do produto</p>
          <p className="text-xs text-muted-foreground">
            {total} de 10 imagens usadas
            {productId ? '' : ' · as imagens são enviadas depois de salvar o produto'}
          </p>
        </div>
        <label className="cursor-pointer rounded-md border border-input px-3 py-1 text-sm text-foreground transition-colors hover:bg-accent">
          <span>{busy ? 'Enviando…' : 'Enviar imagens'}</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            disabled={busy || remaining <= 0}
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </label>
      </div>

      {localError && (
        <p role="alert" className="text-sm text-destructive">
          {localError}
        </p>
      )}

      {loading && <p className="text-sm text-muted-foreground">Carregando imagens…</p>}

      {images.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {images.map((image, index) => (
            <li key={image.id} className="space-y-2 rounded-md border border-input p-2">
              <img
                src={image.url}
                alt={image.alt_text ?? 'Imagem do produto'}
                className="h-32 w-full rounded object-cover"
              />
              <p className="text-xs text-muted-foreground">
                Posição {index + 1}
                {image.is_main ? ' · Principal' : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || index === 0}
                  onClick={() => moveImage(image, -1)}
                  className={smallButton}
                >
                  Subir
                </button>
                <button
                  type="button"
                  disabled={busy || index === images.length - 1}
                  onClick={() => moveImage(image, 1)}
                  className={smallButton}
                >
                  Descer
                </button>
                <button
                  type="button"
                  disabled={busy || image.is_main}
                  onClick={() => setMainImage(image)}
                  className={smallButton}
                >
                  Definir principal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => deleteImage(image)}
                  className="rounded-md border border-input px-2 py-1 text-xs text-destructive transition-colors hover:bg-accent disabled:opacity-50"
                >
                  Excluir
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pending.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Imagens pendentes: serão enviadas ao salvar o produto. A primeira vira a principal se o
            produto ainda não tiver uma.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {pending.map((item, index) => (
              <li key={item.id} className="space-y-2 rounded-md border border-dashed border-input p-2">
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="h-32 w-full rounded object-cover"
                />
                <p className="truncate text-xs text-muted-foreground">
                  {index + 1}. {item.file.name} · pendente
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => movePending(item.id, -1)}
                    className={smallButton}
                  >
                    Subir
                  </button>
                  <button
                    type="button"
                    disabled={index === pending.length - 1}
                    onClick={() => movePending(item.id, 1)}
                    className={smallButton}
                  >
                    Descer
                  </button>
                  <button
                    type="button"
                    onClick={() => removePending(item.id)}
                    className="rounded-md border border-input px-2 py-1 text-xs text-destructive transition-colors hover:bg-accent"
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {total === 0 && !loading && (
        <p className="text-sm text-muted-foreground">Nenhuma imagem enviada ainda.</p>
      )}
    </div>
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
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [slugLocked, setSlugLocked] = useState(false);
  // true quando o slug foi digitado à mão ou já existia no produto: o nome não pode mais sobrescrevê-lo.
  const [slugTouched, setSlugTouched] = useState(false);
  // A geração automática de slug para produtos antigos roda uma única vez por montagem da tela.
  const slugBackfillDone = useRef(false);

  function clearPending() {
    pending.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setPending([]);
  }

  async function copyProductLink(slug: string) {
    const link = productLink(slug);
    try {
      await navigator.clipboard.writeText(link);
      setMessage({ type: 'success', text: 'Link do produto copiado.' });
    } catch {
      setMessage({
        type: 'error',
        text: `Não foi possível copiar automaticamente. Copie manualmente: ${link}`,
      });
    }
  }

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
      const rows = (data ?? []) as ProductRow[];
      const missingSlug = rows.filter((row) => !String(row.slug ?? '').trim());

      // Produtos antigos cadastrados antes da coluna slug: gera um slug único a partir
      // do nome e grava em public.products.slug, sem tocar nos slugs já existentes.
      if (missingSlug.length > 0 && !slugBackfillDone.current) {
        slugBackfillDone.current = true;
        const used = new Set(
          rows
            .map((row) => String(row.slug ?? '').trim().toLowerCase())
            .filter(Boolean),
        );
        let saved = 0;
        let lastError = '';
        for (const row of missingSlug) {
          const slug = nextUniqueSlug(row.title ?? '', used);
          if (!slug) continue;
          used.add(slug.toLowerCase());
          try {
            const { error: slugError } = await withTimeout(
              db.from('products').update({ slug }).eq('id', row.id),
              15000,
              'gravação do slug em public.products',
            );
            if (slugError) throw slugError;
            row.slug = slug;
            saved += 1;
          } catch (err) {
            lastError = describe(err);
          }
        }
        if (saved > 0) {
          setMessage({
            type: 'success',
            text: `Slug gerado automaticamente para ${saved} produto(s).`,
          });
        }
        if (lastError) {
          setMessage({
            type: 'error',
            text: `Não foi possível salvar o slug de alguns produtos: ${lastError}`,
          });
        }
      }

      setProducts(rows);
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
    clearPending();
    setEditingId(null);
    setForm(emptyForm);
    setSlugLocked(false);
    setSlugTouched(false);
    setShowForm(true);
    setMessage(null);
  }

  function openEdit(product: ProductRow) {
    clearPending();
    setEditingId(product.id);
    // Slug existente é preservado; produto antigo sem slug já abre com um slug único
    // gerado a partir do próprio nome, com o link individual visível no formulário.
    const existingSlug = String(product.slug ?? '').trim();
    const takenSlugs = products
      .filter((item) => item.id !== product.id)
      .map((item) => String(item.slug ?? ''));
    setForm({
      ...productToForm(product),
      slug: existingSlug || nextUniqueSlug(product.title ?? '', takenSlugs),
    });
    // Slug permanente: produto já publicado mantém o endereço, mesmo que o nome mude.
    setSlugLocked(Boolean(product.active || product.published_at));
    // Produto que já tem slug salvo não pode ter o slug reescrito pelo nome.
    setSlugTouched(Boolean(existingSlug));
    setShowForm(true);
    setMessage(null);
  }

  function update<K extends keyof ProductForm>(key: K, value: ProductForm[K]) {
    // Edição manual do slug: a partir daqui o nome não sobrescreve mais o campo.
    if (key === 'slug') setSlugTouched(true);
    setForm((current) => {
      const next = { ...current, [key]: value };
      // Antes a condição "!current.slug" barrava a atualização depois da primeira letra:
      // o slug ficava preso ao primeiro caractere digitado ("celular" → "c").
      // Agora o slug acompanha o nome inteiro enquanto não for editado à mão.
      if (key === 'title' && !slugLocked && !slugTouched) {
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

    // Slug: preservado quando o produto já foi publicado; nos demais casos é gerado
    // a partir do nome e ajustado para ser único entre os produtos cadastrados.
    const lockedSlug =
      slugLocked && editingId ? (form.slug.trim() || current?.slug?.trim() || '') : '';
    const cleanBase = slugify(lockedSlug || form.slug.trim() || form.title);
    if (!cleanBase) {
      setMessage({
        type: 'error',
        text: 'Não foi possível gerar o slug: informe um nome com letras ou números.',
      });
      return;
    }

    setSaving(true);
    try {
      let slugSaved = true;
      let payload: ProductPayload = { ...built.payload, slug: cleanBase };

      if (!lockedSlug) {
        const { data: slugRows, error: slugError } = await withTimeout(
          db.from('products').select('id, slug'),
          15000,
          'verificação de slug único',
        );
        if (slugError && !isMissingSlugColumn(slugError)) {
          setMessage({
            type: 'error',
            text: `Não foi possível verificar se o slug é único: ${describe(slugError)}`,
          });
          return;
        }
        if (!slugError) {
          const taken = (slugRows ?? [])
            .filter((row: { id: string }) => row.id !== editingId)
            .map((row: { slug: unknown }) => String(row.slug ?? ''));
          payload = { ...payload, slug: nextUniqueSlug(cleanBase, taken) };
        }
      }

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
          text: isDuplicateSlugError(result.error)
            ? 'Já existe um produto com este slug. Altere o nome ou o slug e salve novamente.'
            : `Não foi possível salvar o produto: ${describe(result.error)}`,
        });
        return;
      }

      const savedRow = (result.data ?? null) as ProductRow | null;
      const savedId = editingId ?? savedRow?.id ?? null;

      // Imagens escolhidas antes de o produto existir: envia agora que há id.
      if (pending.length > 0 && savedId) {
        let basePosition = 0;
        let hasMain = false;
        try {
          const { data: existingImages, error: imagesError } = await withTimeout(
            db
              .from('product_images')
              .select('id, is_main, position')
              .eq('product_id', savedId),
            15000,
            'leitura de public.product_images',
          );
          if (imagesError) throw imagesError;
          const rows = (existingImages ?? []) as { is_main: boolean }[];
          basePosition = rows.length;
          hasMain = rows.some((row) => row.is_main);
        } catch (err) {
          setEditingId(savedId);
          setShowForm(true);
          setMessage({
            type: 'error',
            text: `Produto salvo, mas não foi possível ler as imagens já existentes: ${describe(err)}`,
          });
          await load();
          return;
        }

        const remaining = [...pending];
        let uploaded = 0;
        let uploadError = '';
        while (remaining.length > 0) {
          const item = remaining[0];
          try {
            await uploadProductImage(
              savedId,
              item.file,
              basePosition + uploaded,
              !hasMain && uploaded === 0,
            );
            uploaded += 1;
            remaining.shift();
            URL.revokeObjectURL(item.previewUrl);
          } catch (err) {
            uploadError = describe(err);
            break;
          }
        }

        setPending(remaining);
        await load();

        if (uploadError) {
          setEditingId(savedId);
          setShowForm(true);
          setMessage({
            type: 'error',
            text: `Produto salvo, mas ${
              uploaded > 0 ? `apenas ${uploaded} imagem(ns) foram enviadas` : 'nenhuma imagem foi enviada'
            }: ${uploadError}`,
          });
          return;
        }

        setShowForm(false);
        setEditingId(null);
        setMessage({
          type: 'success',
          text: `Produto salvo com ${uploaded} imagem(ns) enviada(s).`,
        });
        return;
      }

      setShowForm(false);
      setEditingId(null);
      if (slugSaved) {
        setMessage({ type: 'success', text: 'Produto salvo com sucesso.' });
      } else {
        setMessage({
          type: 'error',
          text: 'Produto salvo, mas o slug NÃO foi gravado: a coluna public.products.slug ainda não existe no banco. Autorize a migration complementar para ativar os links individuais.',
        });
      }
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

          <div className="space-y-1">
            <label className="block space-y-1 text-sm text-foreground">
              <span>Slug (endereço individual do produto)</span>
              <input
                className={fieldClass}
                value={form.slug}
                disabled={slugLocked}
                onChange={(e) => update('slug', e.target.value)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {slugLocked
                ? 'Este produto já foi publicado: o slug é permanente e não muda, mesmo que o nome seja alterado.'
                : 'Gerado a partir do nome deste produto. Se já existir, um sufixo numérico é acrescentado automaticamente.'}
            </p>
            {form.slug.trim() && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-all text-xs text-muted-foreground">
                  Link: {productLink(slugify(form.slug.trim() || form.title))}
                </span>
                <button
                  type="button"
                  onClick={() => copyProductLink(slugify(form.slug.trim() || form.title))}
                  className={smallButton}
                >
                  Copiar link
                </button>
              </div>
            )}
          </div>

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

          <ProductImagesField
            productId={editingId}
            pending={pending}
            setPending={setPending}
            onMessage={setMessage}
          />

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
                clearPending();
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
                  </p>
                  {product.slug ? (
                    <p className="break-all text-xs text-muted-foreground">
                      Link: {productLink(product.slug)}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Sem slug salvo — salve o produto para gerar o link individual.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {product.slug && (
                    <button
                      type="button"
                      onClick={() => copyProductLink(product.slug as string)}
                      className="rounded-md border border-input px-3 py-1 text-sm text-foreground transition-colors hover:bg-accent"
                    >
                      Copiar link
                    </button>
                  )}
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
