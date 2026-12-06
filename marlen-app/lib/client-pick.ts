import { fold } from '@/lib/voice';
import type { ClientOption } from '@/lib/types';

/**
 * 0 = el nombre empieza por la búsqueda (Ana).
 * 1 = una palabra empieza (María Ana).
 * 2 = solo está al final o en medio (Susana, Adriana).
 */
export function nameSearchRank(fullName: string, query: string): number {
  const name = fold(fullName);
  const q = fold(query);
  if (!q) return 2;
  if (name.startsWith(q)) return 0;
  if (name.split(/\s+/).some(word => word.startsWith(q))) return 1;
  return 2;
}

function nameSortKey(fullName: string) {
  return fold(fullName).replace(/^[^a-z0-9]+/, '');
}

export function compareNameSearch(aName: string, bName: string, query: string) {
  const rank = nameSearchRank(aName, query) - nameSearchRank(bName, query);
  if (rank) return rank;
  return nameSortKey(aName).localeCompare(nameSortKey(bName), 'es');
}

/** Filtra por nombre o teléfono. Sin texto, devuelve todas: la lista no se esconde. */
export function filterClientOptions(clients: ClientOption[], query: string): ClientOption[] {
  const q = fold(query);
  const digits = query.replace(/\D/g, '');
  if (!q && digits.length < 3) return clients;
  const hits = clients.filter(c =>
    (q && fold(c.full_name).includes(q)) ||
    (digits.length >= 3 && (c.phone ?? '').includes(digits)),
  );
  if (!q) return hits;
  return hits.sort((a, b) => compareNameSearch(a.full_name, b.full_name, q));
}
