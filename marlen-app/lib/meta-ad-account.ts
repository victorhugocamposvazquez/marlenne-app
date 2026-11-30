/** Cuenta publicitaria ligada a la página / usuario (Graph). */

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

/** Primero cuentas de la página; si no hay, las del usuario. */
export async function resolveMetaAdAccount(
  pageId: string,
  userToken: string,
  userFallback: MetaAdAccount | null,
): Promise<MetaAdAccount | null> {
  const byPage = adAccountsFromGraph(await graphList(`${pageId}/adaccounts`, userToken, 'id,name'));
  if (byPage.length) return byPage[0] ?? null;

  const byUser = adAccountsFromGraph(await graphList('me/adaccounts', userToken, 'id,name'));
  if (byUser.length) return byUser[0] ?? null;

  return userFallback;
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