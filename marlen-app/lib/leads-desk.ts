import { cache } from 'react';
import { requireRole } from '@/lib/require-session';
import { parseLeadsListGroup, type LeadsListGroup } from '@/lib/leads-list-group';
import { loadSalonSnap } from '@/lib/salon-snap';

/** Rol, feature y modo de agrupación. El centro sale de la misma lectura que la sesión. */
export const leadsDesk = cache(async () => {
  const me = await requireRole('admin', 'reception');
  let on = false;
  let listGroup: LeadsListGroup = 'campaign';
  try {
    const snap = await loadSalonSnap(me.salon_id);
    on = snap.leads;
    listGroup = parseLeadsListGroup(snap.leadsListGroup);
  } catch {
    /* columnas aún no migradas */
  }
  return { me, on, listGroup };
});
