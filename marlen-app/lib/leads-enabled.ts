import { cache } from 'react';
import { loadSalonSnap } from '@/lib/salon-snap';

/** Lo enciende OPS. Si la columna aún no existe, la función está apagada. */
export const leadsEnabled = cache(async (salonId: string) => (await loadSalonSnap(salonId)).leads);
