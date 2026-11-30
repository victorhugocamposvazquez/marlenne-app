import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/queries';
import { createAdminClient } from '@/lib/supabase/admin';
import { leadsEnabled } from '@/lib/leads-enabled';
import {
  metaOAuthOrigin,
  metaOrigin,
  metaRedirectUri,
  pagesFromGraph,
} from '@/lib/meta-oauth';
import { subscribePageToLeadgen } from '@/lib/meta-page-subscribe';
import {
  insertMetaPageChoices,
  metaSaveNeedsMigration,
  upsertMetaConnection,
} from '@/lib/meta-connection-save';
import { metaTokenHasAdsRead, resolveMetaAdAccount } from '@/lib/meta-ad-account';

export const dynamic = 'force-dynamic';

const STATE_COOKIE = 'meta_oauth_state';
const MODE_COOKIE = 'meta_oauth_mode';

function originOf(req: Request) {
  const url = new URL(req.url);
  return metaOrigin({
    origin: url.origin,
    forwardedHost: req.headers.get('x-forwarded-host'),
    forwardedProto: req.headers.get('x-forwarded-proto'),
  });
}

function sameState(cookie: string | undefined, query: string | null) {
  if (!cookie || !query) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(query);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function graph<T>(path: string, token: string, fields: string): Promise<T | null> {
  const url = new URL(`https://graph.facebook.com/v21.0/${path}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('access_token', token);
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return null;
  return res.json() as Promise<T>;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const fbOrigin = metaOAuthOrigin(req);
  const back = new URL('/ajustes/leads', fbOrigin);
  const fail = (code: string) => {
    back.searchParams.set('error', code);
    const res = NextResponse.redirect(back);
    res.cookies.set(STATE_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
  };

  const me = await getSession();
  if (!me) return NextResponse.redirect(new URL('/login', fbOrigin));
  if (me.role !== 'admin' || !await leadsEnabled(me.salon_id)) return fail('apagado');

  const cookie = cookies().get(STATE_COOKIE)?.value;
  if (!sameState(cookie, url.searchParams.get('state'))) {
    return fail('estado');
  }
  const code = url.searchParams.get('code');
  const appId = process.env.META_APP_ID?.trim();
  const secret = process.env.META_APP_SECRET?.trim();
  if (!code || !appId || !secret) return fail('config');

  const redirectUri = metaRedirectUri(fbOrigin);
  const tokenUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
  tokenUrl.searchParams.set('client_id', appId);
  tokenUrl.searchParams.set('client_secret', secret);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  tokenUrl.searchParams.set('code', code);
  const tokenRes = await fetch(tokenUrl, { cache: 'no-store' });
  const tokenJson = tokenRes.ok
    ? await tokenRes.json() as { access_token?: string }
    : null;
  const userToken = tokenJson?.access_token;
  if (!userToken) return fail('token');

  const longUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
  longUrl.searchParams.set('grant_type', 'fb_exchange_token');
  longUrl.searchParams.set('client_id', appId);
  longUrl.searchParams.set('client_secret', secret);
  longUrl.searchParams.set('fb_exchange_token', userToken);
  const longRes = await fetch(longUrl, { cache: 'no-store' });
  const longJson = longRes.ok ? await longRes.json() as { access_token?: string } : null;
  const access = longJson?.access_token || userToken;

  const hasAdsRead = await metaTokenHasAdsRead(access);
  if (!hasAdsRead) return fail('ads_permiso');

  const pagesPayload = await graph<{ data?: { id?: string; name?: string; access_token?: string }[] }>(
    'me/accounts',
    access,
    'id,name,access_token',
  );
  const pages = pagesFromGraph(pagesPayload);
  if (!pages.length) return fail('paginas');

  const admin = createAdminClient();
  await admin.from('meta_page_choices').delete().eq('salon_id', me.salon_id);
  const choiceRows = await Promise.all(
    pages.map(async page => {
      const account = await resolveMetaAdAccount(page.id, access, page.name);
      return {
        salon_id: me.salon_id,
        page_id: page.id,
        page_name: page.name,
        page_access_token: page.token,
        user_access_token: access,
        ad_account_id: account?.id ?? null,
        ad_account_name: account?.name ?? null,
      };
    }),
  );
  const choiceError = await insertMetaPageChoices(admin, choiceRows);
  if (choiceError) {
    console.error('[meta oauth] page_choices', choiceError.message);
    return fail(metaSaveNeedsMigration(choiceError.message) ? 'migracion' : 'guardar');
  }

  const forcePick = cookies().get(MODE_COOKIE)?.value === 'pick';
  const canAutoSave = pages.length === 1 && !forcePick;
  if (canAutoSave) {
    const page = pages[0];
    const saveError = await upsertMetaConnection(admin, choiceRows[0]!);
    if (saveError) {
      console.error('[meta oauth] meta_connections', saveError.message);
      return fail(metaSaveNeedsMigration(saveError.message) ? 'migracion' : 'guardar');
    }
    await subscribePageToLeadgen(page.id, page.token).catch(() => undefined);
    await admin.from('meta_page_choices').delete().eq('salon_id', me.salon_id);
  } else if (forcePick && pages.length === 1) {
    back.searchParams.set('warn', 'elige_pagina');
  }

  if (!choiceRows.some(r => r.ad_account_id)) {
    back.searchParams.set('warn', 'ads_cuenta');
  }

  const res = NextResponse.redirect(back);
  res.cookies.set(STATE_COOKIE, '', { path: '/', maxAge: 0 });
  res.cookies.set(MODE_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
