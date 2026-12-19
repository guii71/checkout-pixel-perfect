import { createFileRoute } from '@tanstack/react-router';
// Reutiliza o painel administrativo já existente em /admin: nenhum painel novo é criado.
import { AdminArea } from '@/routes/admin/index';

export const Route = createFileRoute('/admin7')({
  head: () => ({
    meta: [
      { title: 'Painel administrativo' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  // AdminArea já valida a sessão e o papel de administrador (public.user_roles via
  // is_admin): sem sessão redireciona para /admin/login, sem permissão mostra
  // "Acesso negado". A proteção real dos dados continua nas políticas RLS do Supabase.
  component: AdminArea,
});
