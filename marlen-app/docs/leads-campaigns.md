# Leads — pestaña Campañas

## Qué hay

- En `/leads`, solo **admin**: pestaña **Campañas** junto a **Bandeja**.
- Árbol desde Meta: **campaña → conjunto → anuncio**, solo si los tres están **ACTIVE**.
- Punto verde pulsante en cada nivel activo.
- Métricas de leads (Marlén) en el periodo elegido: pueden ser **0**; el anuncio sigue visible si está activo en Meta.
- Periodos: Hoy, 7 días, 30 días, Todo (afectan solo a los contadores de leads).

## Reconectar Meta

Tras desplegar token de usuario, conviene **volver a conectar Facebook** en Ajustes → Leads una vez (guarda `user_access_token` para `ads_read`).

## Fase 2 (gasto)

Pendiente: insights (`spend`), CPL, fechas de inicio en Meta, cache `meta_ads_insights`.

Código: `lib/meta-active-catalog.ts`, `lib/leads-campaign-merge.ts`, `app/actions/leads-campaigns.ts`, `components/leads/LeadsCampaignsTab.tsx`.