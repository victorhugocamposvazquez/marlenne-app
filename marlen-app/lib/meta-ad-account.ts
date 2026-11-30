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

async function accountHasAdsForPage(
  accountId: string,
  pageId: string,
  userToken: string,
): Promise<boolean> {
  const { nodes, failed } = await fetchMetaActiveAds(accountId, userToken, pageId);
  if (failed) return false;
  return nodes.length > 0;
}

/**
 * Cuenta publicitaria para la página conectada.
 * 1) Cuentas de la página  2) Entre las del usuario, la que tiene anuncios ACTIVE de esa página.
 */
export async function resolveMetaAdAccount(
  pageId: string,
  userToken: string,
  pageName?: string | null,
): Promise<MetaAdAccount | null> {
  const byPage = adAccountsFromGraph(await graphList(`${pageId}/adaccounts`, userToken, 'id,name'));
  if (byPage.length === 1) return byPage[0] ?? null;
  if (byPage.length > 1) {
    for (const acct of byPage) {
      if (await accountHasAdsForPage(acct.id, pageId, userToken)) return acct;
    }
    return byPage[0] ?? null;
  }

  const byUser = adAccountsFromGraph(await graphList('me/adaccounts', userToken, 'id,name'));
  if (!byUser.length) return null;

  for (const acct of byUser) {
    if (await accountHasAdsForPage(acct.id, pageId, userToken)) return acct;
  }

  if (pageName?.trim()) {
    const key = foldName(pageName).slice(0, 6);
    if (key.length >= 3) {
      const hit = byUser.find(a => foldName(a.name).includes(key));
      if (hit) return hit;
    }
  }

  if (byUser.length === 1) return byUser[0] ?? null;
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