/** Cuenta publicitaria ligada a la página / usuario (Graph). */

import { fetchMetaActiveAds } from '@/lib/meta-active-catalog';
import { adAccountsFromGraph, type MetaAdAccount } from '@/lib/meta-oauth';

type GraphList = { data?: { id?: string; name?: string }[] };

async function graphList(
  path: string,
  token: string,
  fields: string,
): Promise<GraphList | null> {
  const url = new URL(`https://graph.facebook.com/v21.0/${path}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('access_token', token);
  url.searchParams.set('limit', '50');
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return null;
  return res.json() as Promise<GraphList>;
}

function foldName(s: string) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

async function adsForPageCount(
  accountId: string,
  pageId: string,
  userToken: string,
): Promise<number> {
  const { nodes, failed } = await fetchMetaActiveAds(accountId, userToken, pageId);
  if (failed) return 0;
  return nodes.length;
}

/**
 * Cuenta publicitaria cuyos anuncios ACTIVE pertenecen a esta página.
 * No usa la primera cuenta del usuario (puede ser otra marca).
 */
export async function resolveMetaAdAccount(
  pageId: string,
  userToken: string,
  pageName?: string | null,
): Promise<MetaAdAccount | null> {
  const byPage = adAccountsFromGraph(await graphList(`${pageId}/adaccounts`, userToken, 'id,name'));
  const byUser = adAccountsFromGraph(await graphList('me/adaccounts', userToken, 'id,name'));
  const seen = new Set<string>();
  const candidates: MetaAdAccount[] = [];
  for (const acct of [...byPage, ...byUser]) {
    if (seen.has(acct.id)) continue;
    seen.add(acct.id);
    candidates.push(acct);
  }
  if (!candidates.length) return null;

  let best: MetaAdAccount | null = null;
  let bestCount = 0;
  for (const acct of candidates) {
    const n = await adsForPageCount(acct.id, pageId, userToken);
    if (n > bestCount) {
      best = acct;
      bestCount = n;
    }
  }
  if (best) return best;

  if (pageName?.trim()) {
    const key = foldName(pageName);
    const hit = candidates.find(a => {
      const name = foldName(a.name);
      return key.length >= 4 && (name.includes(key.slice(0, 8)) || key.includes(name.slice(0, 8)));
    });
    if (hit) return hit;
  }
  return null;
}

type PermRow = { permission?: string; status?: string };

export async function metaTokenHasAdsRead(userToken: string): Promise<boolean> {
  const url = new URL('https://graph.facebook.com/v21.0/me/permissions');
  url.searchParams.set('access_token', userToken);
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return true;
  const json = (await res.json()) as { data?: PermRow[] };
  const row = json.data?.find(p => p.permission === 'ads_read');
  if (!row) return true;
  return row.status === 'granted';
}