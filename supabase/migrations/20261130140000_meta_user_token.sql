-- Token de usuario (ads_read) para catálogo activo en Leads → Campañas.
-- Solo service role; authenticated no lo lee.

alter table public.meta_connections
  add column if not exists user_access_token text;

alter table public.meta_page_choices
  add column if not exists user_access_token text;

comment on column public.meta_connections.user_access_token is
  'Token de usuario Meta de larga duración (Marketing API). No expuesto al cliente.';