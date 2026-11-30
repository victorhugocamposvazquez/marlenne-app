'use server';

import { requireRole } from '@/lib/require-session';
import { createClient } from '@/lib/supabase/server';
import { leadsEnabled } from '@/lib/leads-enabled';
import {
  aggregateLeadCampaigns,
  type LeadCampaignAggregate,
  type LeadCampaignRow,
} from '@/lib/leads-campaign-stats';
import {
  parseLeadCampaignPeriod,
  type LeadCampaignPeriod,
} from '@/lib/leads-campaign-period';

const ROW_SELECT =
  'campaign_id, campaign_name, ad_id, ad_name, last_channel, client_id, created_at, thumbnail_url';

export async function listLeadCampaignStats(
  periodInput?: string | null,
): Promise<{ period: LeadCampaignPeriod; campaigns: LeadCampaignAggregate[] }> {
  const me = await requireRole('admin');
  const period = parseLeadCampaignPeriod(periodInput);
  const on = await leadsEnabled(me.salon_id);
  if (!on) return { period, campaigns: [] };

  const sb = createClient();
  let query = sb
    .from('leads')
    .select(ROW_SELECT)
    .eq('salon_id', me.salon_id)
    .or('campaign_id.not.is.null,campaign_name.not.is.null,ad_id.not.is.null,ad_name.not.is.null')
    .order('created_at', { ascending: false });

  let { data, error } = await query.is('deleted_at', null);
  if (error && /deleted_at/i.test(error.message)) {
    ({ data, error } = await query);
  }
  if (error) {
    if (/relation .*leads/i.test(error.message)) return { period, campaigns: [] };
    throw new Error(error.message);
  }

  const rows = (data ?? []) as LeadCampaignRow[];
  const adIds = [...new Set(rows.map(r => r.ad_id?.trim()).filter(Boolean))] as string[];
  const metaThumbs: Record<string, string | null> = {};
  if (adIds.length) {
    const { data: ads } = await sb
      .from('meta_ads')
      .select('ad_id, thumbnail_url')
      .eq('salon_id', me.salon_id)
      .in('ad_id', adIds);
    for (const row of ads ?? []) {
      const id = (row.ad_id as string | null)?.trim();
      if (id) metaThumbs[id] = (row.thumbnail_url as string | null) ?? null;
    }
  }

  const campaigns = aggregateLeadCampaigns(rows, period, metaThumbs);
  return { period, campaigns };
}