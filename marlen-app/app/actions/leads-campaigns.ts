'use server';

import { requireRole } from '@/lib/require-session';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { leadsEnabled } from '@/lib/leads-enabled';
import { fetchMetaActiveAds } from '@/lib/meta-active-catalog';
import { resolveMetaAdAccount } from '@/lib/meta-ad-account';
import {
  leadStatsByAdId,
  mergeActiveCatalogWithLeads,
  type LeadCampaignTree,
  type MetaAdCreativeCache,
} from '@/lib/leads-campaign-merge';
import type { LeadCampaignRow } from '@/lib/leads-campaign-stats';
import {
  parseLeadCampaignPeriod,
  type LeadCampaignPeriod,
} from '@/lib/leads-campaign-period';

const ROW_SELECT =
  'campaign_id, campaign_name, ad_id, ad_name, last_channel, client_id, created_at, thumbnail_url';

export type LeadCampaignReconnectReason = 'token' | 'account' | null;

export type LeadCampaignStatsResult = {
  period: LeadCampaignPeriod;
  campaigns: LeadCampaignTree[];
  needsReconnect: boolean;
  reconnectReason: LeadCampaignReconnectReason;
  metaError: boolean;
};

async function loadLeadsForStats(sb: ReturnType<typeof createClient>, salonId: string) {
  let query = sb
    .from('leads')
    .select(ROW_SELECT)
    .eq('salon_id', salonId)
    .order('created_at', { ascending: false });

  let { data, error } = await query.is('deleted_at', null);
  if (error && /deleted_at/i.test(error.message)) {
    ({ data, error } = await query);
  }
  if (error) {
    if (/relation .*leads/i.test(error.message)) return [] as LeadCampaignRow[];
    throw new Error(error.message);
  }
  return (data ?? []) as LeadCampaignRow[];
}

export async function listLeadCampaignStats(
  periodInput?: string | null,
): Promise<LeadCampaignStatsResult> {
  const me = await requireRole('admin');
  const period = parseLeadCampaignPeriod(periodInput);
  const empty: LeadCampaignStatsResult = {
    period,
    campaigns: [],
    needsReconnect: false,
    reconnectReason: null,
    metaError: false,
  };
  const on = await leadsEnabled(me.salon_id);
  if (!on) return empty;

  const sb = createClient();
  const rows = await loadLeadsForStats(sb, me.salon_id);
  const leadByAd = leadStatsByAdId(rows, period);

  let userToken: string | null = null;
  let adAccountId: string | null = null;
  let pageId: string | null = null;
  try {
    const admin = createAdminClient();
    const { data: conn } = await admin
      .from('meta_connections')
      .select('user_access_token, ad_account_id, page_id, page_name')
      .eq('salon_id', me.salon_id)
      .maybeSingle();
    userToken = (conn?.user_access_token as string | null)?.trim() || null;
    adAccountId = (conn?.ad_account_id as string | null)?.trim() || null;
    pageId = (conn?.page_id as string | null)?.trim() || null;
    const pageName = (conn?.page_name as string | null) ?? null;
    if (userToken && pageId) {
      const resolved = await resolveMetaAdAccount(pageId, userToken, pageName);
      if (resolved?.id) {
        if (resolved.id !== adAccountId) {
          adAccountId = resolved.id;
          await admin
            .from('meta_connections')
            .update({
              ad_account_id: resolved.id,
              ad_account_name: resolved.name,
            })
            .eq('salon_id', me.salon_id);
        }
      } else if (!adAccountId) {
        adAccountId = null;
      }
    }
  } catch {
    userToken = null;
  }

  if (!userToken || !adAccountId) {
    return {
      ...empty,
      needsReconnect: true,
      reconnectReason: !userToken ? 'token' : 'account',
    };
  }

  const { nodes: catalog, failed } = await fetchMetaActiveAds(adAccountId, userToken, pageId);
  if (failed) {
    return { ...empty, metaError: true };
  }
  if (!catalog.length) {
    return empty;
  }

  const adIds = [...new Set(catalog.map(a => a.adId))];
  const metaAds: Record<string, MetaAdCreativeCache> = {};
  if (adIds.length) {
    const { data: ads } = await sb
      .from('meta_ads')
      .select('ad_id, thumbnail_url, headline, body')
      .eq('salon_id', me.salon_id)
      .in('ad_id', adIds);
    for (const row of ads ?? []) {
      const id = (row.ad_id as string | null)?.trim();
      if (!id) continue;
      metaAds[id] = {
        thumbnailUrl: (row.thumbnail_url as string | null) ?? null,
        headline: (row.headline as string | null) ?? null,
        body: (row.body as string | null) ?? null,
      };
    }
    for (const row of rows) {
      const id = row.ad_id?.trim();
      if (!id) continue;
      const cur = metaAds[id] ?? {
        thumbnailUrl: null,
        headline: null,
        body: null,
      };
      if (!cur.thumbnailUrl && row.thumbnail_url?.trim()) {
        cur.thumbnailUrl = row.thumbnail_url.trim();
      }
      metaAds[id] = cur;
    }
  }

  const campaigns = mergeActiveCatalogWithLeads(catalog, leadByAd, metaAds);
  return {
    period,
    campaigns,
    needsReconnect: false,
    reconnectReason: null,
    metaError: false,
  };
}