'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/require-session';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { leadsEnabled } from '@/lib/leads-enabled';
import { metaAppConfigured } from '@/lib/meta-oauth';
import { subscribePageToLeadgen } from '@/lib/meta-page-subscribe';
import { metaSaveNeedsMigration, upsertMetaConnection } from '@/lib/meta-connection-save';
import { resolveMetaAdAccount } from '@/lib/meta-ad-account';

export type MetaConnectStatus = {
  enabled: boolean;
  configured: boolean;
  pageId: string | null;
  pageName: string | null;
  adAccountId: string | null;
  adAccountName: string | null;
  /** Token de usuario + cuenta publicitaria guardados (pestaña Campañas). */
  adsCatalogReady: boolean;
  choices: { id: string; name: string }[];
};

const EMPTY: MetaConnectStatus = {
  enabled: false,
  configured: false,
  pageId: null,
  pageName: null,
  adAccountId: null,
  adAccountName: null,
  adsCatalogReady: false,
  choices: [],
};

export async function metaConnectStatus(): Promise<MetaConnectStatus> {
  const me = await requireRole('admin');
  const enabled = await leadsEnabled(me.salon_id);
  const configured = metaAppConfigured({
    appId: process.env.META_APP_ID,
    appSecret: process.env.META_APP_SECRET,
  });
  if (!enabled) return { ...EMPTY, configured };
  const sb = createClient();
  const { data } = await sb
    .from('meta_connections')
    .select('page_id, page_name, ad_account_id, ad_account_name')
    .eq('salon_id', me.salon_id)
    .maybeSingle();
  let choices: { id: string; name: string }[] = [];
  try {
    const admin = createAdminClient();
    const { data: pending } = await admin
      .from('meta_page_choices')
      .select('page_id, page_name')
      .eq('salon_id', me.salon_id);
    choices = (pending ?? []).map(row => ({
      id: row.page_id as string,
      name: (row.page_name as string | null)?.trim() || 'Página de Facebook',
    }));
  } catch {
    choices = [];
  }
  let adsCatalogReady = false;
  try {
    const admin = createAdminClient();
    const { data: sec } = await admin
      .from('meta_connections')
      .select('user_access_token, ad_account_id')
      .eq('salon_id', me.salon_id)
      .maybeSingle();
    adsCatalogReady = Boolean(
      (sec?.user_access_token as string | null)?.trim()
        && (sec?.ad_account_id as string | null)?.trim(),
    );
  } catch {
    adsCatalogReady = false;
  }
  return {
    enabled,
    configured,
    pageId: (data?.page_id as string | undefined) ?? null,
    pageName: (data?.page_name as string | null) ?? null,
    adAccountId: (data?.ad_account_id as string | null) ?? null,
    adAccountName: (data?.ad_account_name as string | null) ?? null,
    adsCatalogReady,
    choices,
  };
}

export async function chooseMetaPage(pageId: string) {
  const me = await requireRole('admin');
  if (!await leadsEnabled(me.salon_id)) {
    return { ok: false as const, error: 'Leads no está activado para este centro' };
  }
  const admin = createAdminClient();
  const { data: choice, error } = await admin
    .from('meta_page_choices')
    .select('page_id, page_name, page_access_token, user_access_token, ad_account_id, ad_account_name')
    .eq('salon_id', me.salon_id)
    .eq('page_id', pageId)
    .maybeSingle();
  if (error || !choice) return { ok: false as const, error: 'Esa página ya no está disponible. Vuelve a conectar.' };
  const userTok = (choice.user_access_token as string | null)?.trim() || null;
  let adAccountId = (choice.ad_account_id as string | null) ?? null;
  let adAccountName = (choice.ad_account_name as string | null) ?? null;
  if (!adAccountId?.trim() && userTok) {
    const resolved = await resolveMetaAdAccount(
      pageId,
      userTok,
      (choice.page_name as string | null) ?? null,
    );
    adAccountId = resolved?.id ?? null;
    adAccountName = resolved?.name ?? null;
  }
  const saveError = await upsertMetaConnection(admin, {
    salon_id: me.salon_id,
    page_id: pageId,
    page_name: (choice.page_name as string | null) ?? null,
    page_access_token: choice.page_access_token as string,
    user_access_token: userTok,
    ad_account_id: adAccountId,
    ad_account_name: adAccountName,
  });
  if (saveError) {
    const hint = metaSaveNeedsMigration(saveError.message)
      ? 'Falta una migración en la base de datos. Avisa a OPS y vuelve a conectar.'
      : saveError.message;
    return { ok: false as const, error: hint };
  }
  const token = (choice.page_access_token as string | null)?.trim();
  if (token) await subscribePageToLeadgen(choice.page_id as string, token).catch(() => undefined);
  await admin.from('meta_page_choices').delete().eq('salon_id', me.salon_id);
  revalidatePath('/ajustes');
  revalidatePath('/ajustes/leads');
  revalidatePath('/leads');
  return { ok: true as const };
}

export async function disconnectMetaPage() {
  const me = await requireRole('admin');
  const admin = createAdminClient();
  await admin.from('meta_connections').delete().eq('salon_id', me.salon_id);
  await admin.from('meta_page_choices').delete().eq('salon_id', me.salon_id);
  revalidatePath('/ajustes');
  revalidatePath('/ajustes/leads');
  revalidatePath('/leads');
  return { ok: true as const };
}
