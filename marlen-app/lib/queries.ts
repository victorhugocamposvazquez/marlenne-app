import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { chunkIds, fetchAllPages, SUPABASE_PAGE_SIZE } from '@/lib/supabase/fetch-all';
import { toTimestamp, dateFromOffset, dayKey, offsetFromDay, weekMondayOffset, isRecallDue } from '@/lib/time';
import { APPT_SELECT, APPT_SELECT_CORE, APPT_SELECT_PAID, mapAppt } from '@/lib/agenda-appt';
import { packExpired, packRemaining } from '@/lib/packs';
import { listClientPacks, listPackTemplates, listSalonPacks } from '@/lib/pack-write';
import { DEFAULT_VOICE_PREFS } from '@/hooks/voice-prefs';
import { personalSalonIdFromPrefs, workspaceFromPrefs } from '@/lib/personal-tasks';
import { voiceFromStaffPrefs } from '@/lib/staff-app-prefs';
import { loadSalonSnap } from '@/lib/salon-snap';
import type { SalonAgendaFeatures } from '@/lib/salon-features';
import type {
  AgendaAppt, AgendaBlock, ClientListRow, ClientOption, ClientPack, ClientRow, Consent, PackTemplate, Provider,
  RecallRow, ServiceCategory, ServiceOption, TreatmentPhoto, TreatmentRow, WaitItem, WeekDay,
} from '@/lib/types';

export async function getSalonAgendaFeatures(salonId: string): Promise<SalonAgendaFeatures> {
  return (await loadSalonSnap(salonId)).features;
}

type StaffSelf = {
  id: string;
  full_name: string;
  role: 'admin' | 'reception' | 'provider';
  salon_id: string;
  initials: string | null;
  color: string | null;
  job_title: string | null;
  app_prefs: unknown;
};

const loadStaffRow = cache(async (staffId: string): Promise<StaffSelf | null> => {
  const sb = createClient();
  const { data } = await sb
    .from('staff')
    .select('id, full_name, role, salon_id, initials, color, job_title, app_prefs')
    .eq('id', staffId)
    .maybeSingle();
  return (data as StaffSelf | null) ?? null;
});

/** Sesión, ficha y centro: una vez por petición aunque la pidan el layout y la página. */
export const getSession = cache(async () => {
  try {
    const sb = createClient();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const data = await loadStaffRow(user.id);
    if (!data) return null;
    const salon = await loadSalonSnap(data.salon_id);
    return {
      id: data.id,
      full_name: data.full_name,
      role: data.role,
      salon_id: data.salon_id,
      initials: data.initials,
      color: data.color,
      job_title: data.job_title,
      email: user.email ?? '',
      salon_name: salon.name,
      wa_confirm_template: salon.waConfirmTemplate,
      workspace: workspaceFromPrefs(data.app_prefs),
      has_personal: Boolean(personalSalonIdFromPrefs(data.app_prefs)),
    };
  } catch {
    return null;
  }
});

export async function getStaffVoicePrefs(staffId: string) {
  try {
    const data = await loadStaffRow(staffId);
    const voice = voiceFromStaffPrefs(data?.app_prefs);
    return voice ? { ...DEFAULT_VOICE_PREFS, ...voice } : null;
  } catch {
    return null;
  }
}

async function queryStaff(includeInactive: boolean): Promise<Provider[]> {
  try {
    const sb = createClient();
    let query = sb
      .from('staff')
      .select('id, full_name, initials, role, job_title, color, is_active, cabin_id')
      .order('sort_order');
    if (!includeInactive) query = query.eq('is_active', true);
    const { data } = await query;
    return (data ?? []) as Provider[];
  } catch {
    return [];
  }
}

const listActiveStaff = cache(() => queryStaff(false));
const listAllStaff = cache(() => queryStaff(true));

export async function listStaff(opts?: { includeInactive?: boolean }): Promise<Provider[]> {
  return opts?.includeInactive ? listAllStaff() : listActiveStaff();
}

export const listProviders = async () =>
  (await listStaff()).filter(s => s.role === 'provider');

export async function listCategories(): Promise<ServiceCategory[]> {
  try {
    const sb = createClient();
    const { data } = await sb
      .from('service_categories')
      .select('id, slug, name, color, sort_order, is_active, opens_treatment')
      .order('sort_order');
    return (data ?? []) as ServiceCategory[];
  } catch {
    return [];
  }
}

function mapService(row: Record<string, unknown>): ServiceOption {
  const cat = row.cat as { name?: string; color?: string } | null;
  return {
    id: row.id as string,
    name: row.name as string,
    category: row.category as string,
    category_id: (row.category_id as string | undefined) ?? undefined,
    category_label: cat?.name,
    category_color: cat?.color,
    color: (row.color as string | null | undefined) ?? null,
    duration_min: row.duration_min as number,
    price_cents: row.price_cents as number,
    is_active: row.is_active as boolean | undefined,
    bookable_online: (row.bookable_online as boolean | undefined) ?? true,
  };
}

export async function listServices(opts?: { includeInactive?: boolean }): Promise<ServiceOption[]> {
  const sb = createClient();
  let query = sb
    .from('services')
    .select('id, name, category, category_id, duration_min, price_cents, is_active, color, bookable_online, cat:service_categories(name, color)')
    .order('sort_order');
  if (!opts?.includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error || !data) {
    let fallback = sb
      .from('services')
      .select('id, name, category, duration_min, price_cents, is_active, bookable_online')
      .order('category')
      .order('sort_order');
    if (!opts?.includeInactive) fallback = fallback.eq('is_active', true);
    const again = await fallback;
    return (again.data ?? []).map(row => mapService(row as Record<string, unknown>));
  }
  return data.map(row => mapService(row as Record<string, unknown>));
}

/** Solo lo que necesita el selector del sheet de nueva cita. */
export async function listClientOptions(): Promise<ClientOption[]> {
  const sb = createClient();
  return fetchAllPages((from, to) =>
    sb.from('clients').select('id, full_name, phone').order('full_name').range(from, to),
  ) as Promise<ClientOption[]>;
}

/** Última cita de la clienta (no cancelada): para «lo de siempre». */
export async function lastAppointmentOf(clientId: string) {
  const sb = createClient();
  const { data } = await sb
    .from('appointments')
    .select('provider_id, service:services(name), provider:staff!appointments_provider_id_fkey(full_name)')
    .eq('client_id', clientId)
    .neq('status', 'cancelled')
    .order('starts_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const service = data.service as { name?: string } | { name?: string }[] | null;
  const provider = data.provider as { full_name?: string } | { full_name?: string }[] | null;
  const serviceName = Array.isArray(service) ? service[0]?.name : service?.name;
  const providerName = Array.isArray(provider) ? provider[0]?.full_name : provider?.full_name;
  if (!serviceName) return null;
  return { serviceName, providerName: providerName ?? '', providerId: data.provider_id as string };
}

export async function getAppointment(id: string): Promise<AgendaAppt | null> {
  const sb = createClient();
  let { data, error } = await sb.from('appointments').select(APPT_SELECT).eq('id', id).maybeSingle();
  if (error && /payment_split/i.test(error.message)) {
    ({ data, error } = await sb.from('appointments').select(APPT_SELECT_PAID).eq('id', id).maybeSingle());
  }
  if (error && /confirmed_at|client_pack|color|paid_cents|payment_method/i.test(error.message)) {
    ({ data, error } = await sb.from('appointments').select(APPT_SELECT_CORE).eq('id', id).maybeSingle());
  }
  return data ? mapAppt(data) : null;
}

export async function getAppointmentSms(id: string) {
  const sb = createClient();
  const { data } = await sb
    .from('sms_log')
    .select('status, sent_at, simulated, delivered_at, error_message')
    .eq('appointment_id', id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as {
    status: string;
    sent_at: string | null;
    simulated: boolean;
    delivered_at: string | null;
    error_message: string | null;
  } | null;
}

export async function getDayAgenda(date: Date, providerIds: string[]) {
  if (providerIds.length === 0) return { appointments: [], blocks: [] as AgendaBlock[] };
  const sb = createClient();
  const from = toTimestamp(date, 0);
  const to = toTimestamp(date, 24 * 60 - 1);

  const load = (cols: string) => sb.from('appointments').select(cols)
    .gte('starts_at', from).lte('starts_at', to)
    .in('provider_id', providerIds).order('starts_at');

  const [appts, blocks] = await Promise.all([
    load(APPT_SELECT),
    sb.from('time_blocks').select('id, provider_id, reason, label, starts_at, duration_min')
      .gte('starts_at', from).lte('starts_at', to)
      .in('provider_id', providerIds),
  ]);

  let rows = appts.data;
  if (appts.error) {
    const msg = appts.error.message;
    let retry = null;
    if (/payment_split/i.test(msg)) retry = await load(APPT_SELECT_PAID);
    if ((!retry || retry.error) && /confirmed_at|client_pack|color|paid_cents|payment_method|payment_split/i.test(msg)) {
      retry = await load(APPT_SELECT_CORE);
    }
    rows = retry?.data ?? null;
    if (!rows) console.error('getDayAgenda', appts.error.message);
  }

  return {
    appointments: (rows ?? []).map(mapAppt).filter(a => a.status !== 'cancelled'),
    blocks: (blocks.data ?? []) as AgendaBlock[],
  };
}

export async function getWeekCounts(providerIds: string[], dayOffset = 0): Promise<WeekDay[]> {
  const mondayOff = weekMondayOffset(dayOffset);
  const names = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const dows = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const empty = dows.map((dow, i) => {
    const offset = mondayOff + i;
    return {
      offset, dow, name: names[i], num: dateFromOffset(offset).getUTCDate(), isToday: offset === 0, appointments: [],
    };
  });
  if (providerIds.length === 0) return empty;

  const sb = createClient();
  const monday = dateFromOffset(mondayOff);
  const sunday = dateFromOffset(mondayOff + 6);

  const { data } = await sb.from('appointments')
    .select('id, starts_at, duration_min, status, price_cents, client_name, service:services(name, category, color), provider:staff!appointments_provider_id_fkey(full_name), client:clients(full_name)')
    .gte('starts_at', toTimestamp(monday, 0))
    .lte('starts_at', toTimestamp(sunday, 24 * 60 - 1))
    .in('provider_id', providerIds)
    .neq('status', 'cancelled')
    .order('starts_at');

  return empty.map(day => ({
    ...day,
    appointments: (data ?? [])
      .filter(a => dayKey(a.starts_at) === dayKey(dateFromOffset(day.offset)))
      .map((a: any) => ({
        id: a.id,
        starts_at: a.starts_at,
        duration_min: a.duration_min,
        category: a.service?.category ?? 'corporal',
        service_color: a.service?.color ?? null,
        client_label: a.client?.full_name ?? a.client_name ?? 'Sin nombre',
        service_name: a.service?.name ?? '',
        provider_name: a.provider?.full_name ?? '',
        status: a.status,
        price_cents: a.price_cents ?? null,
      }))
      .filter(a => a.status !== 'cancelled'),
  }));
}

/** Días del rango [startOffset, startOffset+n) con al menos una cita (no cancelada). */
export async function getBusyOffsets(providerIds: string[], startOffset: number, n = 5): Promise<number[]> {
  if (providerIds.length === 0 || n <= 0) return [];
  const sb = createClient();
  const fromTs = toTimestamp(dateFromOffset(startOffset), 0);
  const toTs = toTimestamp(dateFromOffset(startOffset + n - 1), 24 * 60 - 1);

  const { data: dayKeys, error: rpcErr } = await sb.rpc('agenda_busy_day_keys', {
    p_from: fromTs,
    p_to: toTs,
    p_provider_ids: providerIds,
  });

  if (!rpcErr && Array.isArray(dayKeys)) {
    const busy = new Set<number>();
    for (const key of dayKeys as string[]) {
      const off = offsetFromDay(key);
      if (off >= startOffset && off < startOffset + n) busy.add(off);
    }
    return [...busy];
  }

  const { data } = await sb.from('appointments')
    .select('starts_at, status')
    .gte('starts_at', fromTs)
    .lte('starts_at', toTs)
    .in('provider_id', providerIds);
  const busy = new Set<number>();
  for (const row of data ?? []) {
    if (row.status === 'cancelled') continue;
    const off = offsetFromDay(row.starts_at);
    if (off >= startOffset && off < startOffset + n) busy.add(off);
  }
  return [...busy];
}

export async function listClients(): Promise<ClientListRow[]> {
  const sb = createClient();
  const rows = await fetchAllPages((from, to) =>
    sb
      .from('clients')
      .select('id, full_name, phone, tags, created_at, treatments(service:services(name), closed_at)')
      .order('full_name')
      .range(from, to),
  );
  const ids = rows.map((c: { id: string }) => c.id);

  const nextBy = new Map<string, string>();
  const lastBy = new Map<string, string>();
  const visitsBy = new Map<string, number>();
  const packsBy = new Map<string, string[]>();
  if (ids.length) {
    const now = new Date().toISOString();
    const today = dayKey(new Date());
    const upcoming: { client_id: string | null; starts_at: string }[] = [];
    const past: { client_id: string | null; starts_at: string }[] = [];
    for (const chunk of chunkIds(ids)) {
      const [{ data: up }, { data: done }] = await Promise.all([
        sb.from('appointments')
          .select('client_id, starts_at')
          .in('client_id', chunk)
          .in('status', ['prog', 'curso'])
          .gte('starts_at', now)
          .order('starts_at'),
        sb.from('appointments')
          .select('client_id, starts_at')
          .in('client_id', chunk)
          .eq('status', 'done')
          .gte('starts_at', toTimestamp(dateFromOffset(-400), 0))
          .lt('starts_at', now)
          .order('starts_at', { ascending: false }),
      ]);
      upcoming.push(...(up ?? []));
      past.push(...(done ?? []));
    }
    const packsRes = await sb
      .from('client_packs')
      .select('name, sessions_done, sessions_total, expires_at, owner_client_id, friend_client_id');
    for (const a of upcoming ?? []) {
      if (a.client_id && !nextBy.has(a.client_id)) nextBy.set(a.client_id, a.starts_at);
    }
    for (const a of past ?? []) {
      if (!a.client_id) continue;
      visitsBy.set(a.client_id, (visitsBy.get(a.client_id) ?? 0) + 1);
      if (!lastBy.has(a.client_id)) lastBy.set(a.client_id, a.starts_at);
    }
    if (!packsRes.error) {
      for (const p of packsRes.data ?? []) {
        if (packExpired(p.expires_at, today)) continue;
        if (packRemaining(p) <= 0) continue;
        const label = `${p.name} ${packRemaining(p)}/${p.sessions_total}`;
        for (const cid of [p.owner_client_id, p.friend_client_id]) {
          if (!cid) continue;
          const list = packsBy.get(cid) ?? [];
          list.push(label);
          packsBy.set(cid, list);
        }
      }
    }
  }

  return (rows as unknown as {
    id: string; full_name: string; phone: string | null; tags: string[] | null; created_at: string;
    treatments?: { service?: { name: string } | null; closed_at: string | null }[];
  }[]).map(c => ({
    id: c.id,
    full_name: c.full_name,
    phone: c.phone,
    tags: c.tags ?? [],
    open_treatments: (c.treatments ?? [])
      .filter(t => !t.closed_at)
      .map(t => t.service?.name)
      .filter((n): n is string => !!n),
    open_packs: packsBy.get(c.id) ?? [],
    next_at: nextBy.get(c.id) ?? null,
    last_at: lastBy.get(c.id) ?? null,
    created_at: c.created_at,
    visit_count: visitsBy.get(c.id) ?? 0,
  }));
}

function photoFromRow(row: Record<string, unknown>): TreatmentPhoto {
  return {
    id: row.id as string,
    kind: row.kind as TreatmentPhoto['kind'],
    zone: (row.zone as string | null) ?? null,
    session_no: (row.session_no as number | null) ?? null,
    storage_path: row.storage_path as string,
    taken_at: row.taken_at as string,
  };
}

export async function getClient(id: string) {
  const sb = createClient();
  const [client, treatmentsRes, packs, photosRes] = await Promise.all([
    sb.from('clients').select('*').eq('id', id).maybeSingle(),
    sb.from('treatments')
      .select(`
        id, service_id, zone, sessions_done, sessions_total, last_params, note, opened_at, closed_at,
        service:services(name, category),
        provider:staff!treatments_provider_id_fkey(full_name),
        measurements(id, metric, value_num, value_text, unit, session_no, is_baseline, measured_at)
      `)
      .eq('client_id', id)
      .order('opened_at', { ascending: false }),
    listClientPacks(sb, id),
    sb.from('treatment_photos')
      .select('id, treatment_id, kind, zone, session_no, storage_path, taken_at')
      .eq('client_id', id)
      .order('taken_at', { ascending: false }),
  ]);
  const photosByTx = new Map<string, TreatmentPhoto[]>();
  const clientPhotos: TreatmentPhoto[] = [];
  if (!photosRes.error) {
    for (const row of (photosRes.data ?? []) as Record<string, unknown>[]) {
      const photo = photoFromRow(row);
      const treatmentId = row.treatment_id as string | null;
      if (!treatmentId) {
        clientPhotos.push(photo);
        continue;
      }
      const list = photosByTx.get(treatmentId) ?? [];
      list.push(photo);
      photosByTx.set(treatmentId, list);
    }
  }
  const base = (treatmentsRes.data ?? []) as unknown as Omit<TreatmentRow, 'treatment_photos'>[];
  const treatments: TreatmentRow[] = base.map(t => ({
    ...t,
    treatment_photos: photosByTx.get(t.id) ?? [],
  }));
  return {
    client: (client.data ?? null) as ClientRow | null,
    treatments,
    packs,
    clientPhotos,
  };
}

export async function listSalonPackTemplates(): Promise<PackTemplate[]> {
  return listPackTemplates(createClient(), { includeInactive: true });
}

export async function listSoldPacks(): Promise<ClientPack[]> {
  return listSalonPacks(createClient());
}

export async function listClientAppointments(clientId: string): Promise<AgendaAppt[]> {
  const sb = createClient();
  const primary = await sb
    .from('appointments')
    .select(APPT_SELECT)
    .eq('client_id', clientId)
    .order('starts_at', { ascending: false })
    .limit(60);
  let rows: unknown[] = primary.data ?? [];
  if (primary.error && /confirmed_at|client_pack|color/i.test(primary.error.message)) {
    const retry = await sb
      .from('appointments')
      .select(APPT_SELECT_CORE)
      .eq('client_id', clientId)
      .order('starts_at', { ascending: false })
      .limit(60);
    rows = retry.data ?? [];
  }
  return rows.map(mapAppt);
}

export async function listConsents(clientId: string): Promise<Consent[]> {
  const sb = createClient();
  const { data } = await sb
    .from('consents')
    .select('id, kind, signed_at, expires_at')
    .eq('client_id', clientId)
    .order('signed_at', { ascending: false });
  return (data ?? []) as Consent[];
}

/**
 * El bucket de fotos es privado: hay que firmar cada ruta. Media hora basta
 * para mirar una ficha y evita repartir enlaces que sobrevivan a la sesión.
 */
export async function signedPhotoUrls(paths: string[]) {
  const map: Record<string, string> = {};
  if (!paths.length) return map;
  const sb = createClient();
  const { data } = await sb.storage.from('treatment-photos').createSignedUrls(paths, 60 * 30);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
  }
  return map;
}

type IdRow = { client_id: string | null };

/** Todas las fichas de la consulta, página a página. Un error corta y deja lo ya leído. */
async function collectClientIds(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: IdRow[] | null; error: { message: string } | null }>,
): Promise<Set<string>> {
  const ids = new Set<string>();
  let from = 0;
  for (;;) {
    const { data, error } = await fetchPage(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error || !data?.length) break;
    for (const row of data) if (row.client_id) ids.add(row.client_id);
    if (data.length < SUPABASE_PAGE_SIZE) break;
    from += SUPABASE_PAGE_SIZE;
  }
  return ids;
}

export async function listRecalls(limit = 6): Promise<RecallRow[]> {
  const sb = createClient();
  const now = new Date().toISOString();
  const windowStart = toTimestamp(dateFromOffset(-120), 0);
  const recentStart = toTimestamp(dateFromOffset(-21), 0);
  const [recentIds, upcomingIds] = await Promise.all([
    collectClientIds((from, to) =>
      sb.from('appointments')
        .select('client_id')
        .eq('status', 'done')
        .not('client_id', 'is', null)
        .gte('starts_at', recentStart)
        .lt('starts_at', now)
        .order('id')
        .range(from, to),
    ),
    collectClientIds((from, to) =>
      sb.from('appointments')
        .select('client_id')
        .in('status', ['prog', 'curso'])
        .gte('starts_at', now)
        .not('client_id', 'is', null)
        .order('id')
        .range(from, to),
    ),
  ]);
  const busy = new Set([...recentIds, ...upcomingIds]);
  const seen = new Set<string>();
  const rows: RecallRow[] = [];
  let from = 0;
  while (rows.length < limit) {
    const { data, error } = await sb.from('appointments')
      .select('client_id, starts_at, service:services(name), client:clients(full_name, phone)')
      .eq('status', 'done')
      .not('client_id', 'is', null)
      .gte('starts_at', windowStart)
      .lt('starts_at', recentStart)
      .order('starts_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error || !data?.length) break;
    for (const a of data) {
      if (!a.client_id || seen.has(a.client_id) || busy.has(a.client_id)) continue;
      seen.add(a.client_id);
      if (!isRecallDue(a.starts_at, null)) continue;
      const client = a.client as { full_name?: string; phone?: string | null } | null;
      const service = a.service as { name?: string } | null;
      rows.push({
        client_id: a.client_id,
        full_name: client?.full_name ?? 'Sin nombre',
        phone: client?.phone ?? null,
        last_at: a.starts_at,
        service_name: service?.name ?? null,
      });
      if (rows.length >= limit) break;
    }
    if (rows.length >= limit || data.length < SUPABASE_PAGE_SIZE) break;
    from += SUPABASE_PAGE_SIZE;
  }
  return rows;
}

export async function peekWaitlist() {
  const sb = createClient();
  const [{ count }, first] = await Promise.all([
    sb.from('waitlist').select('id', { count: 'exact', head: true }).is('resolved_at', null),
    sb.from('waitlist')
      .select('preference, client_name, service:services(name), client:clients(full_name)')
      .is('resolved_at', null)
      .order('created_at')
      .limit(1)
      .maybeSingle(),
  ]);
  const row = first.data as {
    preference: string | null;
    client_name: string | null;
    service?: { name?: string } | null;
    client?: { full_name?: string } | null;
  } | null;
  const name = (row?.client?.full_name ?? row?.client_name ?? '').split(' ')[0];
  let hint: string | null = null;
  if (name && row?.preference) hint = `${name} quiere ${row.preference}`;
  else if (name && row?.service?.name) hint = `${name} · ${row.service.name}`;
  else if (name) hint = name;
  return { count: count ?? 0, hint };
}

export async function countWaitlist() {
  const sb = createClient();
  const { count } = await sb
    .from('waitlist')
    .select('id', { count: 'exact', head: true })
    .is('resolved_at', null);
  return count ?? 0;
}

export async function listWaitlist(): Promise<WaitItem[]> {
  const sb = createClient();
  const { data } = await sb
    .from('waitlist')
    .select('id, client_id, client_name, preference, created_at, service:services(name, category), client:clients(full_name, phone)')
    .is('resolved_at', null)
    .order('created_at');
  return (data ?? []) as unknown as WaitItem[];
}

/** Huecos libres vía la función SQL free_slots(). */
export async function freeSlots(
  providerId: string, date: Date | string, durationMin: number, excludeId?: string,
) {
  const sb = createClient();
  const { data } = await sb.rpc('free_slots', {
    p_provider: providerId,
    p_date: dayKey(date),
    p_duration: durationMin,
    p_exclude: excludeId ?? null,
    p_step: 15,
  });
  return (data ?? []) as string[];
}
