/** Upserts Meta sin romper si falta la columna user_access_token (migración pendiente). */

import type { SupabaseClient } from '@supabase/supabase-js';

type MetaPageChoiceRow = {
  salon_id: string;
  page_id: string;
  page_name: string | null;
  page_access_token: string;
  user_access_token?: string | null;
  ad_account_id: string | null;
  ad_account_name: string | null;
};

type MetaConnectionRow = MetaPageChoiceRow;

export function metaSaveNeedsMigration(message: string) {
  return /user_access_token/i.test(message);
}

function withoutUserToken<T extends { user_access_token?: string | null }>(row: T) {
  const { user_access_token: _drop, ...rest } = row;
  return rest;
}

export async function insertMetaPageChoices(
  admin: SupabaseClient,
  rows: MetaPageChoiceRow[],
) {
  let { error } = await admin.from('meta_page_choices').insert(rows);
  if (error && metaSaveNeedsMigration(error.message)) {
    ({ error } = await admin.from('meta_page_choices').insert(rows.map(withoutUserToken)));
  }
  return error;
}

export async function upsertMetaConnection(admin: SupabaseClient, row: MetaConnectionRow) {
  let { error } = await admin.from('meta_connections').upsert(row);
  if (error && metaSaveNeedsMigration(error.message)) {
    ({ error } = await admin.from('meta_connections').upsert(withoutUserToken(row)));
  }
  return error;
}