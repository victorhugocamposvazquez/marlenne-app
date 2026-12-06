import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgendaAppt } from '../lib/types';
import {
  agendaOverlay,
  dropSettledPending,
  hideAppointment,
  mergeAgendaAppointments,
  showPendingAppointments,
} from '../lib/pending-appts';

function card(id: string, minuteIso: string): AgendaAppt {
  return {
    id,
    provider_id: 'pro',
    provider_name: 'Ana',
    client_id: null,
    client_label: 'Lucía',
    service_id: 'svc',
    service_name: 'Láser',
    category: 'laser',
    param_keys: [],
    starts_at: minuteIso,
    ends_at: minuteIso,
    duration_min: 30,
    status: 'prog',
    price_cents: 0,
    paid_cents: 0,
    payment_method: null,
    payment_split: null,
    treatment_id: null,
    session_no: null,
    note: null,
    client_phone: null,
    confirmed_at: null,
    client_pack_id: null,
    pack_name: null,
  };
}

test('la cita se pinta al guardar y se quita cuando el día ya la trae', () => {
  const saved = card('a1', '2026-12-06T10:00:00.000Z');
  showPendingAppointments([saved]);
  const shown = mergeAgendaAppointments([], '2026-12-06T10:00:00.000Z');
  assert.equal(shown.some(row => row.id === 'a1' && row.client_label === 'Lucía'), true);

  dropSettledPending([saved]);
  assert.equal(agendaOverlay().pending.some(row => row.id === 'a1'), false);

  const gone = card('a3', '2026-12-06T12:00:00.000Z');
  hideAppointment('a3');
  const afterHide = mergeAgendaAppointments([gone], '2026-12-06T12:00:00.000Z');
  assert.equal(afterHide.some(row => row.id === 'a3'), false);
});
