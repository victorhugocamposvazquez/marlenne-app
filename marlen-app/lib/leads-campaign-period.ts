/** Ventanas de tiempo para estadísticas de campañas (sin next). */

export type LeadCampaignPeriod = 'today' | '7d' | '30d' | 'all';

const MS_DAY = 86_400_000;
const TZ = 'Europe/Madrid';

export function parseLeadCampaignPeriod(raw: string | null | undefined): LeadCampaignPeriod {
  if (raw === 'today' || raw === '7d' || raw === '30d' || raw === 'all') return raw;
  return '7d';
}

/** Inicio de ventana (inclusive), o null = todo. */
export function leadCampaignSince(period: LeadCampaignPeriod, now = new Date()): string | null {
  if (period === 'all') return null;
  const t = now.getTime();
  if (period === 'today') {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}T00:00:00.000+01:00`;
    return new Date(t - (t % MS_DAY)).toISOString();
  }
  const days = period === '7d' ? 7 : 30;
  return new Date(t - days * MS_DAY).toISOString();
}

export const LEAD_CAMPAIGN_PERIODS: { id: LeadCampaignPeriod; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: 'all', label: 'Todo' },
];