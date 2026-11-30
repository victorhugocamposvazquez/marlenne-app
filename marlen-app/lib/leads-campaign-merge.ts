/** Árbol campaña → conjunto → anuncio (Meta ACTIVE) + métricas de leads. */

import { leadTone, type LeadTone } from '@/lib/leads';
import type { MetaActiveAdNode } from '@/lib/meta-active-catalog';
import type { LeadCampaignPeriod } from '@/lib/leads-campaign-period';
import { leadCampaignSince } from '@/lib/leads-campaign-period';
import type { LeadCampaignRow } from '@/lib/leads-campaign-stats';

export type LeadStatsSlice = {
  total: number;
  none: number;
  call: number;
  whatsapp: number;
  converted: number;
  firstAt: string | null;
  lastAt: string | null;
};

export type MetaAdCreativeCache = {
  thumbnailUrl: string | null;
  headline: string | null;
  body: string | null;
};

export type LeadAdInCampaignStats = LeadStatsSlice & {
  adId: string;
  adName: string;
  thumbnailUrl: string | null;
  headline: string | null;
  body: string | null;
  /** Siempre true en esta vista (solo ACTIVE en Meta). */
  active: true;
};

export type LeadAdsetAggregate = LeadStatsSlice & {
  adsetId: string;
  adsetName: string;
  active: true;
  ads: LeadAdInCampaignStats[];
};

export type LeadCampaignTree = LeadStatsSlice & {
  campaignId: string;
  campaignName: string;
  active: true;
  adsets: LeadAdsetAggregate[];
};

function emptySlice(): LeadStatsSlice {
  return { total: 0, none: 0, call: 0, whatsapp: 0, converted: 0, firstAt: null, lastAt: null };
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

function addSlice(target: LeadStatsSlice, source: LeadStatsSlice) {
  target.total += source.total;
  target.none += source.none;
  target.call += source.call;
  target.whatsapp += source.whatsapp;
  target.converted += source.converted;
  if (source.firstAt && (!target.firstAt || source.firstAt < target.firstAt)) target.firstAt = source.firstAt;
  if (source.lastAt && (!target.lastAt || source.lastAt > target.lastAt)) target.lastAt = source.lastAt;
}

export function leadStatsByAdId(
  rows: LeadCampaignRow[],
  period: LeadCampaignPeriod,
  now = new Date(),
): Map<string, LeadStatsSlice> {
  const since = leadCampaignSince(period, now);
  const byAd = new Map<string, LeadStatsSlice>();
  for (const row of rows) {
    const adId = row.ad_id?.trim();
    if (!adId) continue;
    if (since && row.created_at < since) continue;
    let slice = byAd.get(adId);
    if (!slice) {
      slice = emptySlice();
      byAd.set(adId, slice);
    }
    bump(slice, leadTone(row.last_channel), Boolean(row.client_id), row.created_at);
  }
  return byAd;
}

export function mergeActiveCatalogWithLeads(
  catalog: MetaActiveAdNode[],
  leadByAd: Map<string, LeadStatsSlice>,
  metaAds: Record<string, MetaAdCreativeCache>,
): LeadCampaignTree[] {
  type Camp = {
    campaignId: string;
    campaignName: string;
    adsets: Map<string, { adsetId: string; adsetName: string; ads: LeadAdInCampaignStats[] }>;
    stats: LeadStatsSlice;
  };

  const campaigns = new Map<string, Camp>();

  for (const node of catalog) {
    let camp = campaigns.get(node.campaignId);
    if (!camp) {
      camp = {
        campaignId: node.campaignId,
        campaignName: node.campaignName,
        adsets: new Map(),
        stats: emptySlice(),
      };
      campaigns.set(node.campaignId, camp);
    }
    let adset = camp.adsets.get(node.adsetId);
    if (!adset) {
      adset = { adsetId: node.adsetId, adsetName: node.adsetName, ads: [] };
      camp.adsets.set(node.adsetId, adset);
    }
    const adStats = leadByAd.get(node.adId) ?? emptySlice();
    const creative = metaAds[node.adId];
    adset.ads.push({
      ...adStats,
      adId: node.adId,
      adName: node.adName,
      thumbnailUrl: creative?.thumbnailUrl ?? null,
      headline: creative?.headline ?? null,
      body: creative?.body ?? null,
      active: true,
    });
    addSlice(camp.stats, adStats);
  }

  const out: LeadCampaignTree[] = [];
  for (const camp of campaigns.values()) {
    const adsets: LeadAdsetAggregate[] = [];
    for (const raw of camp.adsets.values()) {
      const adsetStats = emptySlice();
      const ads = [...raw.ads].sort((a, b) => b.total - a.total || a.adName.localeCompare(b.adName, 'es'));
      for (const ad of ads) addSlice(adsetStats, ad);
      adsets.push({
        ...adsetStats,
        adsetId: raw.adsetId,
        adsetName: raw.adsetName,
        active: true,
        ads,
      });
    }
    adsets.sort((a, b) => b.total - a.total || a.adsetName.localeCompare(b.adsetName, 'es'));
    out.push({
      ...camp.stats,
      campaignId: camp.campaignId,
      campaignName: camp.campaignName,
      active: true,
      adsets,
    });
  }
  out.sort((a, b) => b.total - a.total || a.campaignName.localeCompare(b.campaignName, 'es'));
  return out;
}