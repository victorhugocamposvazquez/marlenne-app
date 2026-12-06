import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, dayKey, minutesOfDay, toTimestamp, weekdayUtc } from '@/lib/time';
import { moveAppointment } from '@/lib/move-appointment';
import { refuseOffline } from '@/lib/offline';
import type { Waiter } from '@/lib/types';

export type WriteResult = { ok: boolean; error: string | null; id?: string; waiters?: Waiter[] };

const BUSY = 'Ese hueco ya está ocupado';
const FORBIDDEN = 'No se ha podido guardar';

function overlapMsg(msg: string) {
  return /overlap|exclusion|bloqueada/i.test(msg);
}

async function matchingWaiters(
  sb: SupabaseClient, salonId: string, serviceId: string,
): Promise<Waiter[]> {
  const { data } = await sb
    .from('waitlist')
    .select('id, client_id, client_name, preference, service_id, service:services(name), client:clients(full_name, phone)')
    .eq('salon_id', salonId)
    .is('resolved_at', null)
    .or(`service_id.eq.${serviceId},service_id.is.null`)
    .order('created_at')
    .limit(8);
  return (data ?? []).map(w => {
    const row = w as {
      id: string;
      client_id: string | null;
      client_name: string | null;
      preference: string | null;
      service?: { name?: string } | null;
      client?: { full_name?: string; phone?: string | null } | null;
    };
    return {
      id: row.id,
      client_id: row.client_id,
      name: row.client?.full_name ?? row.client_name ?? 'Sin nombre',
      phone: row.client?.phone ?? null,
      service: row.service?.name ?? null,
      preference: row.preference,
    };
  });
}

/** Huecos que caben en la jornada, ya sin solapes ni bloqueos. */
export async function slotsFor(
  sb: SupabaseClient,
  providerId: string, date: string, durationMin: number, excludeId?: string,
) {
  const { data } = await sb.rpc('free_slots', {
    p_provider: providerId,
    p_date: dayKey(date),
    p_duration: durationMin,
    p_exclude: excludeId ?? null,
    p_step: 15,
  });
  return ((data ?? []) as string[]).map(minutesOfDay);
}

export async function createAppointment(
  sb: SupabaseClient,
  input: {
    clientId?: string; clientName?: string; serviceId: string; providerId: string;
    date: string; startMin: number; note?: string; clientPackId?: string;
  },
): Promise<WriteResult> {
  const off = refuseOffline();
  if (off) return off;
  const params: {
    p_client_id: string | null;
    p_client_name: string | null;
    p_service_id: string;
    p_provider_id: string;
    p_starts_at: string;
    p_note: string | null;
    p_client_pack_id?: string;
  } = {
    p_client_id: input.clientId ?? null,
    p_client_name: input.clientName ?? null,
    p_service_id: input.serviceId,
    p_provider_id: input.providerId,
    p_starts_at: toTimestamp(input.date, input.startMin),
    p_note: input.note ?? null,
  };
  if (input.clientPackId) params.p_client_pack_id = input.clientPackId;
  const { data, error } = await sb.rpc('create_appointment', params);
  if (error) {
    return { ok: false, error: overlapMsg(error.message) ? BUSY : (error.message || FORBIDDEN) };
  }
  const row = data as { ok?: boolean; code?: string; id?: string } | null;
  if (row?.ok && row.id) return { ok: true, error: null, id: row.id };
  if (row?.code === 'overlap' || row?.code === 'blocked') return { ok: false, error: BUSY };
  if (row?.code === 'pack') return { ok: false, error: 'Ese bono no se puede usar en esta cita' };
  return { ok: false, error: FORBIDDEN };
}

/**
 * La primera cita tiene que caber. Las siguientes se saltan si el hueco está ocupado.
 * El bono solo cuenta en la primera. Con `anchorId`, esa cita ya existe: `dates` son solo las siguientes.
 */
export async function createRecurringAppointments(
  sb: SupabaseClient,
  input: {
    clientId?: string; clientName?: string; serviceId: string; providerId: string;
    dates: string[]; startMin: number; clientPackId?: string; anchorId?: string;
  },
): Promise<WriteResult & { saved: number; skipped: number; ids: string[] }> {
  const ids: string[] = [];
  if (input.anchorId) ids.push(input.anchorId);
  let skipped = 0;
  let lastErr: string | null = null;
  const one = (date: string, pack: boolean) => createAppointment(sb, {
    clientId: input.clientId,
    clientName: input.clientName,
    serviceId: input.serviceId,
    providerId: input.providerId,
    date,
    startMin: input.startMin,
    clientPackId: pack ? input.clientPackId : undefined,
  });
  const restFrom = input.anchorId ? 0 : 1;
  if (!input.anchorId) {
    const first = await one(input.dates[0], true);
    if (!first.ok || !first.id) {
      return { ok: false, error: first.error ?? FORBIDDEN, saved: 0, skipped: 0, ids: [] };
    }
    ids.push(first.id);
  }
  const rest = await Promise.all(input.dates.slice(restFrom).map(date => one(date, false)));
  for (const created of rest) {
    if (created.ok && created.id) {
      ids.push(created.id);
      continue;
    }
    skipped += 1;
    lastErr = created.error;
  }
  if (!ids.length) {
    return { ok: false, error: lastErr ?? FORBIDDEN, saved: 0, skipped, ids: [] };
  }
  if (ids.length > 1) {
    await sb.from('appointments').update({ series_id: crypto.randomUUID() }).in('id', ids);
  }
  return { ok: true, error: null, id: ids[0], saved: ids.length, skipped, ids };
}

export async function updateStatus(sb: SupabaseClient, id: string, status: string): Promise<WriteResult> {
  const off = refuseOffline();
  if (off) return off;
  const { error } = await sb.from('appointments').update({ status }).eq('id', id);
  return { ok: !error, error: error?.message ?? null };
}

export async function cancelAppointment(sb: SupabaseClient, id: string): Promise<WriteResult> {
  const off = refuseOffline();
  if (off) return off;
  const { data: appt } = await sb
    .from('appointments')
    .select('id, salon_id, service_id')
    .eq('id', id)
    .maybeSingle();
  const waiters = appt
    ? await matchingWaiters(sb, appt.salon_id, appt.service_id)
    : [];
  const { data: { user } } = await sb.auth.getUser();
  let { error } = await sb.from('appointments').update({
    status: 'cancelled',
    cancelled_by: user?.id ?? null,
  }).eq('id', id);
  if (error && /cancelled_by|cancelled_at|cancel_reason/i.test(error.message)) {
    ({ error } = await sb.from('appointments').update({ status: 'cancelled' }).eq('id', id));
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null, waiters };
}

/** Cambia clienta, tratamiento, día, hora o profesional de una cita existente. */
export async function updateAppointment(
  sb: SupabaseClient,
  input: {
    id: string;
    clientId?: string;
    clientName?: string;
    serviceId: string;
    providerId: string;
    date: string;
    startMin: number;
  },
): Promise<WriteResult> {
  const off = refuseOffline();
  if (off) return off;
  const { data: svc } = await sb
    .from('services')
    .select('duration_min, price_cents')
    .eq('id', input.serviceId)
    .maybeSingle();
  if (!svc) return { ok: false, error: 'Servicio no encontrado' };

  const { error: upErr } = await sb.from('appointments').update({
    client_id: input.clientId ?? null,
    client_name: input.clientId ? null : (input.clientName?.trim() || null),
    service_id: input.serviceId,
    duration_min: svc.duration_min,
    price_cents: svc.price_cents,
  }).eq('id', input.id);
  if (upErr) return { ok: false, error: overlapMsg(upErr.message) ? BUSY : upErr.message };

  const moved = await moveAppointment(sb, {
    id: input.id,
    date: input.date,
    startMin: input.startMin,
    providerId: input.providerId,
  });
  return { ok: moved.ok, error: moved.error };
}

export async function updateAppointmentNote(sb: SupabaseClient, id: string, note: string): Promise<WriteResult> {
  const { error } = await sb.from('appointments').update({ note: note.trim() || null }).eq('id', id);
  return { ok: !error, error: error?.message ?? null };
}

export async function updateAppointmentPayment(
  sb: SupabaseClient,
  id: string,
  input: {
    paidCents: number;
    paymentMethod: string | null;
    paymentSplit?: Record<string, number> | null;
  },
): Promise<WriteResult> {
  const method = input.paymentMethod && ['cash', 'card', 'bizum', 'mixed'].includes(input.paymentMethod)
    ? input.paymentMethod
    : null;

  let paid = Math.max(0, Math.round(input.paidCents));
  let split: Record<string, number> | null = null;

  if (method === 'mixed') {
    split = {};
    const src = input.paymentSplit ?? {};
    for (const key of ['cash', 'card', 'bizum'] as const) {
      const n = Math.max(0, Math.round(Number(src[key]) || 0));
      if (n > 0) split[key] = n;
    }
    paid = Object.values(split).reduce((s, n) => s + n, 0);
    if (Object.keys(split).length === 0) split = null;
  }

  const { error } = await sb.from('appointments').update({
    paid_cents: paid,
    payment_method: method,
    payment_split: method === 'mixed' ? split : null,
  }).eq('id', id);

  if (error && /payment_split/i.test(error.message)) {
    const retry = await sb.from('appointments').update({
      paid_cents: paid,
      payment_method: method === 'mixed' ? 'mixed' : method,
    }).eq('id', id);
    return { ok: !retry.error, error: retry.error?.message ?? null };
  }

  return { ok: !error, error: error?.message ?? null };
}

export async function createBlock(
  sb: SupabaseClient,
  input: {
    providerId: string; date: string; startMin: number; durationMin: number;
    reason: string; label?: string; weekdays?: boolean;
  },
): Promise<WriteResult> {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Sin sesión' };
  const { data: staff } = await sb.from('staff').select('salon_id').eq('id', user.id).maybeSingle();
  if (!staff) return { ok: false, error: 'Sin sesión' };

  const dates = input.weekdays
    ? Array.from({ length: 28 }, (_, i) => addDays(input.date, i))
      .filter(d => { const w = weekdayUtc(d); return w !== 0 && w !== 6; })
    : [input.date];

  let ok = 0;
  let lastErr: string | null = null;
  for (const date of dates) {
    const { error } = await sb.from('time_blocks').insert({
      salon_id: staff.salon_id,
      provider_id: input.providerId,
      reason: input.reason,
      label: input.label?.trim() || null,
      starts_at: toTimestamp(date, input.startMin),
      duration_min: input.durationMin,
    });
    if (!error) ok += 1;
    else lastErr = overlapMsg(error.message) ? BUSY : error.message;
  }
  if (ok === 0) return { ok: false, error: lastErr ?? FORBIDDEN };
  return { ok: true, error: null };
}

export async function deleteBlock(sb: SupabaseClient, id: string): Promise<WriteResult> {
  const { error } = await sb.from('time_blocks').delete().eq('id', id);
  return { ok: !error, error: error?.message ?? null };
}

export async function addToWaitlist(
  sb: SupabaseClient,
  input: { clientId?: string; clientName?: string; serviceId?: string; preference?: string },
): Promise<WriteResult> {
  const off = refuseOffline();
  if (off) return off;
  if (!input.clientId && !input.clientName?.trim()) {
    return { ok: false, error: 'Indica quién espera' };
  }
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Sin sesión' };
  const { data: staff } = await sb.from('staff').select('salon_id').eq('id', user.id).maybeSingle();
  if (!staff) return { ok: false, error: 'Sin sesión' };
  const { error } = await sb.from('waitlist').insert({
    salon_id: staff.salon_id,
    client_id: input.clientId ?? null,
    client_name: input.clientId ? null : input.clientName!.trim(),
    service_id: input.serviceId || null,
    preference: input.preference?.trim() || null,
  });
  return { ok: !error, error: error?.message ?? null };
}

export async function resolveWaitlist(sb: SupabaseClient, id: string): Promise<WriteResult> {
  const { error } = await sb.from('waitlist').update({ resolved_at: new Date().toISOString() }).eq('id', id);
  return { ok: !error, error: error?.message ?? null };
}

/** Marca hecha y, si el trigger abrió tratamiento, guarda params/medidas. */
export async function closeSession(
  sb: SupabaseClient,
  input: {
    appointmentId: string;
    params?: Record<string, string>;
    note?: string;
    measurements?: { metric: string; value?: number; text?: string; unit?: string }[];
  },
): Promise<WriteResult> {
  const { error: statusErr } = await sb
    .from('appointments')
    .update({ status: 'done' })
    .eq('id', input.appointmentId);
  if (statusErr) return { ok: false, error: statusErr.message };

  const { data: appt } = await sb
    .from('appointments')
    .select('id, treatment_id, session_no')
    .eq('id', input.appointmentId)
    .maybeSingle();

  if (appt?.treatment_id) {
    const filled = Object.fromEntries(
      Object.entries(input.params ?? {}).filter(([, v]) => v.trim()),
    );
    const patch: Record<string, unknown> = {};
    if (Object.keys(filled).length) patch.last_params = filled;
    if (input.note?.trim()) patch.note = input.note.trim();
    if (Object.keys(patch).length) {
      const { error } = await sb.from('treatments').update(patch).eq('id', appt.treatment_id);
      if (error) return { ok: false, error: error.message };
    }

    const measures = (input.measurements ?? []).filter(m => m.value != null || m.text?.trim());
    if (measures.length) {
      const { error } = await sb.from('measurements').insert(
        measures.map(m => ({
          treatment_id: appt.treatment_id,
          appointment_id: input.appointmentId,
          session_no: appt.session_no,
          metric: m.metric,
          value_num: m.value ?? null,
          value_text: m.text?.trim() || null,
          unit: m.unit ?? null,
        })),
      );
      if (error) return { ok: false, error: error.message };
    }
  }

  return { ok: true, error: null };
}

/** Abre el compartimento del servicio sin marcar ninguna cita como hecha. */
export async function openTreatmentForPhotos(
  sb: SupabaseClient,
  input: { clientId: string; serviceId: string },
): Promise<WriteResult> {
  const { data: existing } = await sb
    .from('treatments')
    .select('id')
    .eq('client_id', input.clientId)
    .eq('service_id', input.serviceId)
    .is('closed_at', null)
    .order('opened_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing?.id) return { ok: true, error: null, id: existing.id };

  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Sin sesión' };
  const { data: staff } = await sb.from('staff').select('salon_id').eq('id', user.id).maybeSingle();
  if (!staff?.salon_id) return { ok: false, error: 'Sin sesión' };
  const { data: svc } = await sb.from('services').select('default_sessions').eq('id', input.serviceId).maybeSingle();
  const total = Math.max(Number(svc?.default_sessions) || 1, 1);
  const { data, error } = await sb.from('treatments').insert({
    salon_id: staff.salon_id,
    client_id: input.clientId,
    service_id: input.serviceId,
    sessions_done: 0,
    sessions_total: total,
  }).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? 'No se ha podido abrir el tratamiento' };
  return { ok: true, error: null, id: data.id };
}

export async function addTreatmentPhoto(
  sb: SupabaseClient,
  input: {
    treatmentId?: string;
    clientId?: string;
    kind: 'before' | 'after';
    zone?: string;
    sessionNo?: number;
    storagePath: string;
  },
): Promise<WriteResult> {
  if (!input.treatmentId && !input.clientId) {
    return { ok: false, error: 'Falta la clienta de la foto' };
  }
  const { error } = await sb.from('treatment_photos').insert({
    treatment_id: input.treatmentId ?? null,
    client_id: input.treatmentId ? null : input.clientId,
    kind: input.kind,
    zone: input.zone?.trim() || null,
    session_no: input.sessionNo ?? null,
    storage_path: input.storagePath,
  });
  return { ok: !error, error: error?.message ?? null };
}

export async function deleteTreatmentPhoto(
  sb: SupabaseClient,
  input: { id: string; storagePath: string },
): Promise<WriteResult> {
  const { error } = await sb.from('treatment_photos').delete().eq('id', input.id);
  if (error) return { ok: false, error: error.message };
  await sb.storage.from('treatment-photos').remove([input.storagePath]);
  return { ok: true, error: null };
}
