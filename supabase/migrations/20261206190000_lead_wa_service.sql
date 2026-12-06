-- Plantilla de WhatsApp por servicio. El alta de leads sigue si la columna aún no está.

do $$
declare
  cname text;
begin
  select c.conname into cname
  from pg_constraint c
  where c.conrelid = 'public.lead_wa_templates'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%scope%';
  if cname is not null then
    execute format('alter table public.lead_wa_templates drop constraint %I', cname);
  end if;
end $$;

alter table public.lead_wa_templates
  add constraint lead_wa_templates_scope_check
  check (scope in ('salon', 'campaign', 'ad', 'service'));

alter table public.lead_wa_templates
  add column if not exists service_id uuid references public.services(id) on delete cascade;

create unique index if not exists lead_wa_service_idx
  on public.lead_wa_templates (salon_id, service_id)
  where scope = 'service' and service_id is not null;
