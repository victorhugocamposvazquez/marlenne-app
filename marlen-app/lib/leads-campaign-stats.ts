/** Agregación campaña / anuncio desde filas de leads (testeable). */

import { leadTone, type LeadTone } from '@/lib/leads';
import type { LeadCampaignPeriod } from '@/lib/leads-campaign-period';
import { leadCampaignSince } from '@/lib/leads-campaign-period';

export type LeadStatsSlice = {
  total: number;
  none: number;
  call: number;
  whatsapp: number;
  converted: number;
  firstAt: string | null;
  lastAt: string | null;
};

export type LeadAdCampaignStats = LeadStatsSlice & {
  adId: string | null;
  adName: string;
  thumbnailUrl: string | null;
};

export type LeadCampaignAggregate = LeadStatsSlice & {
  campaignId: string | null;
  campaignName: string;
  /** Primer lead registrado (todo el historial, sin papelera). */
  activeSince: string | null;
  ads: LeadAdCampaignStats[];
};

export type LeadCampaignRow = {
  campaign_id: string | null;
  campaign_name: string | null;
  ad_id: string | null;
  ad_name: string | null;
  last_channel: string | null;
  client_id: string | null;
  created_at: string;
  thumbnail_url: string | null;
};

function emptySlice(): LeadStatsSlice {
  return { total: 0, none: 0, call: 0, whatsapp: 0, converted: 0, firstAt: null, lastAt: null };
}

function campaignKey(row: LeadCampaignRow) {
  const id = row.campaign_id?.trim();
  if (id) return `id:${id}`;
  const name = row.campaign_name?.trim();
  if (name) return `name:${name.toLowerCase()}`;
  if (row.ad_id?.trim() || row.ad_name?.trim()) return '__no_campaign__';
  return null;
}

function adKey(row: LeadCampaignRow) {
  const id = row.ad_id?.trim();
  if (id) return `id:${id}`;
  const name = row.ad_name?.trim();
  if (name) return `name:${name.toLowerCase()}`;
  return 'unknown';
}

function bump(slice: LeadStatsSlice, tone: LeadTone, converted: boolean, at: string) {
  slice.total += 1;
  if (tone === 'none') slice.none += 1;
  if (tone === 'call') slice.call += 1;
  if (tone === 'whatsapp') slice.whatsapp += 1;
  if (converted) slice.converted += 1;
  if (!slice.firstAt || at < slice.firstAt) slice.firstAt = at;
  if (!slice.lastAt || at > slice.lastAt) slice.lastAt = at;
}

function displayCampaignName(row: LeadCampaignRow) {
  if (campaignKey(row) === '__no_campaign__') return 'Sin campaña Meta';
  return row.campaign_name?.trim() || row.campaign_id?.trim() || 'Sin campaña';
}

function displayAdName(row: LeadCampaignRow) {
  return row.ad_name?.trim() || row.ad_id?.trim() || 'Anuncio';
}

export function aggregateLeadCampaigns(
  rows: LeadCampaignRow[],
  period: LeadCampaignPeriod,
  metaThumbs: Record<string, string | null>,
  now = new Date(),
): LeadCampaignAggregate[] {
  const since = leadCampaignSince(period, now);
  const byCampaign = new Map<string, {
    campaignId: string | null;
    campaignName: string;
    period: LeadStatsSlice;
    activeSince: string | null;
    ads: Map<string, LeadAdCampaignStats & { thumb?: string | null }>;
  }>();

  for (const row of rows) {
    const cKey = campaignKey(row);
    if (!cKey) continue;
    let camp = byCampaign.get(cKey);
    if (!camp) {
      camp = {
        campaignId: row.campaign_id?.trim() || null,
        campaignName: displayCampaignName(row),
        period: emptySlice(),
        activeSince: null,
        ads: new Map(),
      };
      byCampaign.set(cKey, camp);
    }
    const at = row.created_at;
    if (!camp.activeSince || at < camp.activeSince) camp.activeSince = at;

    const inPeriod = !since || row.created_at >= since;
    if (!inPeriod) continue;

    const tone = leadTone(row.last_channel);
    const converted = Boolean(row.client_id);
    bump(camp.period, tone, converted, at);

    const aKey = adKey(row);
    let ad = camp.ads.get(aKey);
    if (!ad) {
      const adId = row.ad_id?.trim() || null;
      ad = {
        ...emptySlice(),
        adId,
        adName: displayAdName(row),
        thumbnailUrl: (adId && metaThumbs[adId]) || row.thumbnail_url?.trim() || null,
      };
      camp.ads.set(aKey, ad);
    }
    bump(ad, tone, converted, at);
    if (!ad.thumbnailUrl && row.thumbnail_url?.trim()) ad.thumbnailUrl = row.thumbnail_url.trim();
    if (!ad.thumbnailUrl && ad.adId && metaThumbs[ad.adId]) ad.thumbnailUrl = metaThumbs[ad.adId];
  }

  const out: LeadCampaignAggregate[] = [];
  for (const camp of byCampaign.values()) {
    if (camp.period.total === 0) continue;
    const ads = [...camp.ads.values()]
      .sort((a, b) => b.total - a.total || a.adName.localeCompare(b.adName, 'es'));
    out.push({
      ...camp.period,
      campaignId: camp.campaignId,
      campaignName: camp.campaignName,
      activeSince: camp.activeSince,
      ads,
    });
  }
  out.sort((a, b) => b.total - a.total || a.campaignName.localeCompare(b.campaignName, 'es'));
  return out;
}