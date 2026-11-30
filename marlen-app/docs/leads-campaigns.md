# Leads — pestaña Campañas (fase 1)

## Qué hay

- En `/leads`, solo **admin**: pestaña **Campañas** junto a **Bandeja**.
- Métricas desde la tabla `leads` (sin papelera): totales, sin tocar / llamado / WhatsApp, convertidos a clienta.
- Periodos: Hoy, 7 días, 30 días, Todo.
- Desglose por anuncio (miniatura de `meta_ads` o del lead).
- Enlace a la bandeja con filtro por campaña o anuncio (`?section=inbox&campaign=…` o `&ad=…`).

“Primer lead en Marlén” = fecha del lead más antiguo de esa campaña (histórico). No es la fecha de inicio del anuncio en Meta.

## Fase 2 (gasto y conjuntos)

Pendiente cuando toque:

1. Persistir token de usuario Meta (OAuth) además del token de página.
2. Campos `adset_id` / `adset_name` en `leads` si Graph los expone.
3. Sync Marketing API: campañas, conjuntos, anuncios (`effective_status`), **insights** (`spend`, acciones lead).
4. Cache opcional `meta_ads_insights` y UI con CPL, presupuesto diario y enlace a Ads Manager.

Código: `app/actions/leads-campaigns.ts`, `lib/leads-campaign-stats.ts`, `components/leads/LeadsCampaignsTab.tsx`.