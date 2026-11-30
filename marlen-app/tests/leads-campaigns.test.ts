import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateLeadCampaigns, type LeadCampaignRow } from '@/lib/leads-campaign-stats';
import { leadCampaignSince, parseLeadCampaignPeriod } from '@/lib/leads-campaign-period';
import { adBelongsToFacebookPage, parseActiveAdsPage } from '@/lib/meta-active-catalog';
import { leadStatsByAdId, mergeActiveCatalogWithLeads } from '@/lib/leads-campaign-merge';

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
});

test('parseActiveAdsPage solo ACTIVE con campaña y conjunto ACTIVE', () => {
  const nodes = parseActiveAdsPage({
    data: [
      {
        id: 'ad1',
        name: 'Anuncio 1',
        effective_status: 'ACTIVE',
        campaign: { id: 'c1', name: 'Camp', effective_status: 'ACTIVE' },
        adset: { id: 's1', name: 'Set', effective_status: 'ACTIVE' },
        creative: { object_story_spec: { page_id: '111' } },
      },
      {
        id: 'ad2',
        name: 'Pausado',
        effective_status: 'PAUSED',
        campaign: { id: 'c1', name: 'Camp', effective_status: 'ACTIVE' },
        adset: { id: 's1', name: 'Set', effective_status: 'ACTIVE' },
      },
      {
        id: 'ad3',
        name: 'Set pausado',
        effective_status: 'ACTIVE',
        campaign: { id: 'c1', name: 'Camp', effective_status: 'ACTIVE' },
        adset: { id: 's2', name: 'Set 2', effective_status: 'PAUSED' },
      },
    ],
  }, '111');
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0]!.adId, 'ad1');
});

test('adBelongsToFacebookPage excluye otra página', () => {
  assert.equal(
    adBelongsToFacebookPage(
      { creative: { object_story_spec: { page_id: 'tere' } } },
      'vhv',
    ),
    false,
  );
  assert.equal(
    adBelongsToFacebookPage(
      { creative: { object_story_spec: { page_id: 'tere' } } },
      'tere',
    ),
    true,
  );
  assert.equal(adBelongsToFacebookPage({}, 'tere'), false);
  assert.equal(
    adBelongsToFacebookPage({ creative: { actor_id: 'tere' } }, 'tere'),
    true,
  );
});

test('mergeActiveCatalogWithLeads muestra anuncios sin leads', () => {
  const catalog = [
    {
      adId: 'a1',
      adName: 'A',
      adsetId: 's1',
      adsetName: 'Conjunto',
      campaignId: 'c1',
      campaignName: 'Campaña',
    },
  ];
  const rows: LeadCampaignRow[] = [];
  const stats = leadStatsByAdId(rows, '7d');
  const tree = mergeActiveCatalogWithLeads(catalog, stats, {});
  assert.equal(tree.length, 1);
  assert.equal(tree[0]!.total, 0);
  assert.equal(tree[0]!.adsets[0]!.ads[0]!.total, 0);
});

test('mergeActiveCatalogWithLeads suma leads por anuncio', () => {
  const catalog = [
    {
      adId: 'a1',
      adName: 'A',
      adsetId: 's1',
      adsetName: 'Conjunto',
      campaignId: 'c1',
      campaignName: 'Campaña',
    },
  ];
  const rows: LeadCampaignRow[] = [
    {
      campaign_id: 'c1',
      campaign_name: 'Campaña',
      ad_id: 'a1',
      ad_name: 'A',
      last_channel: 'call',
      client_id: null,
      created_at: '2026-11-29T10:00:00.000Z',
      thumbnail_url: null,
    },
  ];
  const now = new Date('2026-11-30T12:00:00.000Z');
  const stats = leadStatsByAdId(rows, '7d', now);
  const tree = mergeActiveCatalogWithLeads(catalog, stats, {});
  assert.equal(tree[0]!.total, 1);
  assert.equal(tree[0]!.call, 1);
});