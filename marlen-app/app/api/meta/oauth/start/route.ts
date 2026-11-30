import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/queries';
import { leadsEnabled } from '@/lib/leads-enabled';
import { metaAppConfigured, metaAuthUrl, metaOAuthOrigin, metaOrigin, metaRedirectUri } from '@/lib/meta-oauth';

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

export async function GET(req: Request) {
  const url = new URL(req.url);
  const fbOrigin = metaOAuthOrigin(req);
  const here = originOf(req);
  if (fbOrigin !== here) {
    const jump = new URL(req.url);
    jump.protocol = new URL(fbOrigin).protocol;
    jump.host = new URL(fbOrigin).host;
    return NextResponse.redirect(jump);
  }
  const me = await getSession();
  const back = new URL('/ajustes/leads', fbOrigin);
  if (!me) return NextResponse.redirect(new URL('/login', fbOrigin));
  if (me.role !== 'admin') return NextResponse.redirect(new URL('/ajustes', fbOrigin));
  if (!await leadsEnabled(me.salon_id)) {
    back.searchParams.set('error', 'apagado');
    return NextResponse.redirect(back);
  }
  const appId = process.env.META_APP_ID?.trim() ?? '';
  if (!metaAppConfigured({ appId, appSecret: process.env.META_APP_SECRET })) {
    back.searchParams.set('error', 'config');
    return NextResponse.redirect(back);
  }
  const state = randomBytes(16).toString('hex');
  const rerequest = url.searchParams.get('rerequest') === '1';
  const target = metaAuthUrl({
    appId,
    redirectUri: metaRedirectUri(fbOrigin),
    state,
    configId: rerequest ? null : process.env.META_LOGIN_CONFIG_ID,
    rerequest,
  });
  // Página intermedia, sin caché: el navegador no reabre el error anterior de Facebook.
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Conectar Facebook</title></head><body><p>Abriendo Facebook…</p><script>location.replace(${JSON.stringify(target)})</script></body></html>`;
  const res = new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  if (rerequest) {
    res.cookies.set(MODE_COOKIE, 'pick', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
  } else {
    res.cookies.set(MODE_COOKIE, '', { path: '/', maxAge: 0 });
  }
  return res;
}
