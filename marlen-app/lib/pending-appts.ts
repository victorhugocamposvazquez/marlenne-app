import type { AgendaAppt } from '@/lib/types';
import { dayKey, minutesOfDay } from '@/lib/time';

type Overlay = { pending: AgendaAppt[]; hidden: string[] };

let overlay: Overlay = { pending: [], hidden: [] };
const listeners = new Set<() => void>();

function emit(next: Overlay) {
  overlay = next;
  for (const listener of listeners) listener();
}

export function agendaOverlay() {
  return overlay;
}

export function subscribeAgendaOverlay(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** La cita se ve en la agenda en cuanto se guarda, sin esperar a recargar el día. */
export function showPendingAppointments(cards: AgendaAppt[]) {
  if (!cards.length) return;
  const ids = new Set(cards.map(card => card.id));
  emit({
    pending: [...overlay.pending.filter(card => !ids.has(card.id)), ...cards],
    hidden: overlay.hidden.filter(id => !ids.has(id)),
  });
}

export function hideAppointment(id: string) {
  if (overlay.hidden.includes(id) && !overlay.pending.some(card => card.id === id)) return;
  emit({
    pending: overlay.pending.filter(card => card.id !== id),
    hidden: overlay.hidden.includes(id) ? overlay.hidden : [...overlay.hidden, id],
  });
}

function sameSlot(a: AgendaAppt, b: AgendaAppt) {
  return a.provider_id === b.provider_id
    && a.duration_min === b.duration_min
    && dayKey(a.starts_at) === dayKey(b.starts_at)
    && minutesOfDay(a.starts_at) === minutesOfDay(b.starts_at);
}

/** Quita la copia local cuando el día cargado ya trae esa cita. */
export function dropSettledPending(server: AgendaAppt[]) {
  if (!overlay.pending.length) return;
  const next = overlay.pending.filter(card => {
    const saved = server.find(row => row.id === card.id);
    return !saved || !sameSlot(saved, card);
  });
  if (next.length === overlay.pending.length) return;
  emit({ pending: next, hidden: overlay.hidden });
}

export function mergeAgendaAppointments(server: AgendaAppt[], dateIso: string): AgendaAppt[] {
  const hidden = new Set(overlay.hidden);
  const day = dayKey(dateIso);
  const byId = new Map<string, AgendaAppt>();
  for (const row of server) {
    if (!hidden.has(row.id)) byId.set(row.id, row);
  }
  for (const card of overlay.pending) {
    if (dayKey(card.starts_at) !== day || hidden.has(card.id)) continue;
    byId.set(card.id, { ...byId.get(card.id), ...card });
  }
  return [...byId.values()];
}
