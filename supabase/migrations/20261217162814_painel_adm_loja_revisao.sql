-- Revisao da migration 20261217160559_painel_adm_loja.sql
-- Complementar: nao altera a migration original nem recria objetos.
-- Preserva todos os dados existentes.

-- 1) Remove a leitura publica das configuracoes da loja
drop policy if exists store_settings_public_select on public.store_settings;

-- 2) Leitura exclusiva para administradores
drop policy if exists store_settings_admin_select on public.store_settings;
create policy store_settings_admin_select on public.store_settings
  for select to authenticated
  using (public.is_admin());

-- 3) O selo 'verificado' do vendedor passa a iniciar desmarcado,
--    mesmo que a tabela ja exista
alter table public.seller_profile
  alter column verified set default false;
