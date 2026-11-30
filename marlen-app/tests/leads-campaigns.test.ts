import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateLeadCampaigns, type LeadCampaignRow } from '@/lib/leads-campaign-stats';
import { leadCampaignSince, parseLeadCampaignPeriod } from '@/lib/leads-campaign-period';

test('parseLeadCampaignPeriod', () => {
  assert.equal(parseLeadCampaignPeriod('30d'), '30d');
  assert.equal(parseLeadCampaignPeriod(null), '7d');
  assert.equal(parseLeadCampaignPeriod('oops'), '7d');
});

test('leadCampaignSince acota ventana 7d', () => {
  const now = new Date('2026-11-30T12:00:00.000Z');
  const since = leadCampaignSince('7d', now);
  assert.ok(since);
  assert.ok(new Date(since!).getTime() < now.getTime());
});

test('aggregateLeadCampaigns agrupa campaña y anuncios', () => {
  const rows: LeadCampaignRow[] = [
    {
      campaign_id: 'c1',
      campaign_name: 'HIFU',
      ad_id: 'a1',
      ad_name: 'Anuncio A',
      last_channel: null,
      client_id: null,
      created_at: '2026-11-28T10:00:00.000Z',
      thumbnail_url: null,
    },
    {
      campaign_id: 'c1',
      campaign_name: 'HIFU',
      ad_id: 'a1',
      ad_name: 'Anuncio A',
      last_channel: 'whatsapp',
      client_id: 'client-1',
      created_at: '2026-11-29T10:00:00.000Z',
      thumbnail_url: null,
    },
    {
      campaign_id: 'c2',
      campaign_name: 'Láser',
      ad_id: 'a2',
      ad_name: 'Anuncio B',
      last_channel: 'call',
      client_id: null,
      created_at: '2026-11-01T10:00:00.000Z',
      thumbnail_url: null,
    },
  ];
  const now = new Date('2026-11-30T12:00:00.000Z');
  const all = aggregateLeadCampaigns(rows, 'all', {}, now);
  assert.equal(all.length, 2);
  const hifu = all.find(c => c.campaignName === 'HIFU');
  assert.ok(hifu);
  assert.equal(hifu!.total, 2);
  assert.equal(hifu!.none, 1);
  assert.equal(hifu!.whatsapp, 1);
  assert.equal(hifu!.converted, 1);
  assert.equal(hifu!.ads.length, 1);
  assert.equal(hifu!.ads[0]!.total, 2);

  const week = aggregateLeadCampaigns(rows, '7d', {}, now);
  assert.equal(week.find(c => c.campaignName === 'Láser'), undefined);
  assert.equal(week.find(c => c.campaignName === 'HIFU')?.total, 2);
});