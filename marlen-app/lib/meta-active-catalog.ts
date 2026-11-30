/** Anuncios ACTIVE en Meta (campaña + conjunto + anuncio). Sin next ni DOM. */

const GRAPH = 'https://graph.facebook.com/v21.0';

export type MetaActiveAdNode = {
  adId: string;
  adName: string;
  adsetId: string;
  adsetName: string;
  campaignId: string;
  campaignName: string;
};

type GraphEntity = {
  id?: string;
  name?: string;
  effective_status?: string;
};

type GraphAd = {
  id?: string;
  name?: string;
  effective_status?: string;
  campaign?: GraphEntity;
  adset?: GraphEntity;
  creative?: {
    actor_id?: string;
    object_story_spec?: { page_id?: string };
    object_story_id?: string;
    effective_object_story_id?: string;
  };
};

type GraphPage = {
  data?: GraphAd[];
  paging?: { next?: string };
};

function isActive(row: GraphEntity | GraphAd | undefined) {
  return row?.effective_status === 'ACTIVE';
}

/** Página del creativo. Sin dato, no se asume que sea la página del centro. */
export function adCreativePageId(row: GraphAd): string | null {
  const spec = row.creative?.object_story_spec?.page_id?.trim();
  if (spec) return spec;
  const actor = row.creative?.actor_id?.trim();
  if (actor) return actor;
  const story = (row.creative?.effective_object_story_id || row.creative?.object_story_id)?.trim();
  if (!story) return null;
  const head = story.split('_')[0]?.trim();
  return head || null;
}

export function adBelongsToFacebookPage(row: GraphAd, pageId: string | null | undefined): boolean {
  if (!pageId?.trim()) return true;
  const pid = adCreativePageId(row);
  if (!pid) return false;
  return pid === pageId.trim();
}

/** Filas planas: solo anuncios ACTIVE con campaña y conjunto ACTIVE. */
export function parseActiveAdsPage(
  payload: GraphPage | null | undefined,
  pageId?: string | null,
): MetaActiveAdNode[] {
  const out: MetaActiveAdNode[] = [];
  for (const row of payload?.data ?? []) {
    const adId = row.id?.trim();
    if (!adId || !isActive(row)) continue;
    if (!adBelongsToFacebookPage(row, pageId)) continue;
    const campaign = row.campaign;
    const adset = row.adset;
    if (!campaign?.id?.trim() || !adset?.id?.trim()) continue;
    if (!isActive(campaign) || !isActive(adset)) continue;
    out.push({
      adId,
      adName: row.name?.trim() || adId,
      adsetId: adset.id.trim(),
      adsetName: adset.name?.trim() || 'Conjunto',
      campaignId: campaign.id.trim(),
      campaignName: campaign.name?.trim() || 'Campaña',
    });
  }
  return out;
}

function actPath(adAccountId: string) {
  const id = adAccountId.trim();
  return id.startsWith('act_') ? id : `act_${id}`;
}

export type MetaActiveAdsFetch = {
  nodes: MetaActiveAdNode[];
  /** true si Graph no respondió bien (token, permisos, cuenta). */
  failed: boolean;
};

const AD_FIELDS = [
  'id',
  'name',
  'effective_status',
  'campaign{id,name,effective_status}',
  'adset{id,name,effective_status}',
];

const CREATIVE_FIELDS = [
  'creative{actor_id,object_story_spec{page_id},object_story_id,effective_object_story_id}',
  'creative{actor_id,object_story_id}',
];

/** Anuncios ACTIVE de la cuenta, solo los de la página conectada. */
export async function fetchMetaActiveAds(
  adAccountId: string,
  userToken: string,
  pageId?: string | null,
): Promise<MetaActiveAdsFetch> {
  const base = `${GRAPH}/${actPath(adAccountId)}/ads?effective_status=["ACTIVE"]&limit=200`;
  let fields = [...AD_FIELDS, CREATIVE_FIELDS[0]].join(',');
  let url: string | null =
    `${base}&fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(userToken)}`;
  const all: MetaActiveAdNode[] = [];
  const seen = new Set<string>();

  let failed = false;
  let retriedCreative = false;
  while (url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      if (!retriedCreative && all.length === 0) {
        retriedCreative = true;
        fields = [...AD_FIELDS, CREATIVE_FIELDS[1]].join(',');
        url = `${base}&fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(userToken)}`;
        continue;
      }
      failed = all.length === 0;
      break;
    }
    const json = (await res.json()) as GraphPage;
    for (const node of parseActiveAdsPage(json, pageId)) {
      if (seen.has(node.adId)) continue;
      seen.add(node.adId);
      all.push(node);
    }
    url = json.paging?.next?.trim() || null;
  }
  return { nodes: all, failed };
}