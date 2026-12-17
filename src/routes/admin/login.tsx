import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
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

async function hasAdminRole(userId: string): Promise<boolean> {
  const { data, error } = await db
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('role', 'admin')
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const user = data.session?.user;
        if (user && (await hasAdminRole(user.id))) {
          if (active) navigate({ to: '/admin', replace: true });
          return;
        }
      } catch {
        // Falha ao restaurar a sessão ou ler o papel: libera o formulário para novo login.
      } finally {
        // Sem este finally, qualquer erro aqui deixava 'checking' em true e o botão
        // ficava desabilitado para sempre, sem mensagem nenhuma na tela.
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

    setLoading(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (authError || !data.user) {
        setError('E-mail ou senha inválidos.');
        return;
      }

      let admin = false;
      try {
        admin = await hasAdminRole(data.user.id);
      } catch {
        await supabase.auth.signOut();
        setError('Não foi possível verificar a permissão desta conta. Tente novamente.');
        return;
      }

      if (!admin) {
        await supabase.auth.signOut();
        setError('Acesso negado: esta conta não possui permissão de administrador.');
        return;
      }

      navigate({ to: '/admin', replace: true });
    } catch {
      setError('Não foi possível conectar ao servidor de autenticação. Verifique sua conexão e tente novamente.');
    } finally {
      setLoading(false);
    }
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
          {loading ? 'Entrando…' : checking ? 'Entrar' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
