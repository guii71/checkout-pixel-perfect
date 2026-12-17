import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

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

async function checkAdminRole(userId: string): Promise<RoleCheck> {
  const { data, error } = await db.from('user_roles').select('role').eq('user_id', userId);
  if (error) {
    return { ok: false, detail: [error.code, error.message].filter(Boolean).join(' — ') };
  }
  const roles = (data ?? []).map((row: { role: unknown }) => String(row.role));
  return { ok: true, admin: roles.includes('admin'), roles };
}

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
        await supabase.auth.signOut();
        if (active) {
          setReason('Não foi possível ler public.user_roles. Verifique a conexão e tente novamente.');
          setState('denied');
        }
        return;
      }
      if (!active) return;
      if (!check.ok) {
        denied.current = true;
        await supabase.auth.signOut();
        if (active) {
          setReason(`Falha ao ler public.user_roles: ${check.detail}`);
          setState('denied');
        }
        return;
      }
      if (!check.admin) {
        denied.current = true;
        await supabase.auth.signOut();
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

    supabase.auth.getSession().then(({ data }) => {
      verify(data.session?.user?.id, data.session?.user?.email);
    });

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
    await supabase.auth.signOut();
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
        <section className="rounded-lg border border-input bg-card p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-foreground">Acesso liberado</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Você está autenticado como administrador. O cadastro de produtos, as imagens, as seções
            e o perfil do vendedor entram nas próximas etapas.
          </p>
        </section>
      </div>
    </main>
  );
}
