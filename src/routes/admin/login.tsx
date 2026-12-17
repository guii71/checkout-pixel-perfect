import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/admin/login')({
  head: () => ({
    meta: [
      { title: 'Acesso administrativo' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: AdminLogin,
});

// O client do projeto ainda não tem os tipos gerados das tabelas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type RoleCheck =
  | { ok: true; admin: boolean; roles: string[] }
  | { ok: false; detail: string };

/**
 * Nenhuma chamada ao Supabase pode ficar pendurada: sem isto, um await que nunca
 * resolve mantinha o botão preso em "Entrando…" para sempre.
 */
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

/**
 * Lê TODOS os papéis da conta. Antes isto usava maybeSingle(), que devolve erro
 * quando a conta tem mais de um papel — e esse erro era tratado como "falha ao
 * verificar permissão", encerrando o login mesmo para quem é admin.
 */
async function checkAdminRole(userId: string): Promise<RoleCheck> {
  const { data, error } = await withTimeout(
    db.from('user_roles').select('role').eq('user_id', userId),
    6000,
    'leitura de public.user_roles',
  );
  if (error) {
    return { ok: false, detail: [error.code, error.message].filter(Boolean).join(' — ') };
  }
  const roles = (data ?? []).map((row: { role: unknown }) => String(row.role));
  return { ok: true, admin: roles.includes('admin'), roles };
}

function describe(err: unknown): string {
  if (!err) return 'erro desconhecido';
  if (typeof err === 'string') return err;
  const e = err as { code?: string; message?: string; status?: number };
  return [e.code, e.status ? `HTTP ${e.status}` : '', e.message].filter(Boolean).join(' — ') || 'erro desconhecido';
}

async function safeSignOut() {
  try {
    await withTimeout(supabase.auth.signOut(), 5000, 'encerrar sessão');
  } catch {
    // Encerrar a sessão é apenas limpeza: nunca pode travar o fluxo de login.
  }
}

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  // Se o usuário já clicou em Entrar, a verificação de sessão inicial não pode mais
  // rodar: ela disputava a trava de autenticação do navegador com o login e cada
  // tentativa abandonada por tempo limite deixava a trava ocupada para a seguinte.
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (submitting.current) {
        if (active) setChecking(false);
        return;
      }
      try {
        const { data, error: sessionError } = await withTimeout(
          supabase.auth.getSession(),
          5000,
          'restaurar sessão',
        );
        if (sessionError) throw sessionError;
        const user = data.session?.user;
        if (user) {
          const check = await checkAdminRole(user.id);
          // Redireciona no máximo uma vez por sessão do navegador: sem esta trava, /admin e
          // /admin/login trocavam de tela em laço e cada volta repetia a leitura do papel.
          let already = false;
          try {
            already = sessionStorage.getItem('admin-login-redirected') === '1';
          } catch {
            already = false;
          }
          if (check.ok && check.admin && active && !already) {
            try {
              sessionStorage.setItem('admin-login-redirected', '1');
            } catch {
              // sem storage disponível: segue com a navegação única
            }
            navigate({ to: '/admin', replace: true });
            return;
          }
        }
      } catch (err) {
        // Etapa 1: falha ao restaurar a sessão. Não bloqueia o formulário.
        if (active) setError(`Etapa 1 — não foi possível restaurar a sessão: ${describe(err)}`);
      } finally {
        // O formulário precisa ficar utilizável em qualquer cenário.
        if (active) setChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Informe o e-mail e a senha.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Informe um e-mail válido.');
      return;
    }

    submitting.current = true;
    setLoading(true);
    let authenticated = false;
    try {
      // Etapa 2: o Supabase recebe o e-mail e a senha.
      let userId = '';
      let hasSession = false;
      try {
        const { data, error: authError } = await withTimeout(
          supabase.auth.signInWithPassword({ email: trimmedEmail, password }),
          8000,
          'signInWithPassword',
        );
        if (authError) {
          setError(`Etapa 2 — o Supabase recusou o login (e-mail ou senha): ${describe(authError)}`);
          return;
        }
        if (!data?.user) {
          setError('Etapa 2 — o Supabase não devolveu o usuário para este e-mail.');
          return;
        }
        userId = data.user.id;
        // signInWithPassword já devolve a sessão pronta: reler getSession() custava mais
        // uma ida ao armazenamento (no preview, até 2s por chamada) e podia ficar
        // pendurada atrás da trava de autenticação.
        hasSession = Boolean(data.session);
      } catch (err) {
        setError(`Etapa 2 — a chamada de login não chegou ao Supabase: ${describe(err)}`);
        return;
      }

      // Etapa 3: a sessão precisa existir de fato — conferida na própria resposta do
      // login, sem uma nova leitura ao Supabase (era esta releitura que alongava o login).
      if (!hasSession) {
        setError('Etapa 3 — a senha foi aceita, mas nenhuma sessão foi criada. Tente novamente.');
        return;
      }

      // Etapa 4: a conta precisa ter role = 'admin' em public.user_roles.
      let check: RoleCheck;
      try {
        check = await checkAdminRole(userId);
      } catch (err) {
        await safeSignOut();
        setError(`Etapa 4 — a consulta a public.user_roles falhou: ${describe(err)}`);
        return;
      }
      if (!check.ok) {
        await safeSignOut();
        setError(`Etapa 4 — a consulta a public.user_roles falhou: ${check.detail}`);
        return;
      }
      if (!check.admin) {
        await safeSignOut();
        const found = check.roles.length ? check.roles.join(', ') : 'nenhum papel cadastrado';
        setError(`Etapa 4 — acesso negado: esta conta não tem role = 'admin' (papéis encontrados: ${found}).`);
        return;
      }

      authenticated = true;
    } catch (err) {
      setError(`Falha inesperada no login: ${describe(err)}`);
    } finally {
      // O carregamento termina SEMPRE, antes de qualquer navegação: era o await da
      // navegação para /admin que mantinha o botão preso em "Entrando…".
      setLoading(false);
    }

    if (!authenticated) return;

    // Etapa 5: redirecionamento para o painel (sem await: não pode bloquear a tela).
    try {
      navigate({ to: '/admin', replace: true });
    } catch (err) {
      setError(`Etapa 5 — autenticado, mas o redirecionamento para /admin falhou: ${describe(err)}`);
    }
    // Segurança contra navegação silenciosa: só redireciona se ainda estiver na tela de login,
    // e apenas uma vez por sessão de navegador, para não criar laço.
    // Sem recarregamento automático da página: ele reiniciava a verificação de sessão e
    // podia provocar novas tentativas de autenticação, alongando o login por minutos.
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-sm space-y-4 rounded-lg border border-input bg-card p-6 shadow-sm"
      >
        <div>
          <h1 className="text-xl font-semibold text-foreground">Acesso administrativo</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Entre com a conta de administrador da loja.
          </p>
        </div>
        <label className="block space-y-1 text-sm text-foreground">
          <span>E-mail</span>
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          />
        </label>
        <label className="block space-y-1 text-sm text-foreground">
          <span>Senha</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {loading ? 'Entrando…' : 'Entrar'}
        </button>
        {checking && (
          <p className="text-center text-xs text-muted-foreground">Verificando sessão existente…</p>
        )}
      </form>
    </main>
  );
}
