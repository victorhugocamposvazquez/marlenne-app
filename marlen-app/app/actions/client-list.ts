'use server';

import { CLIENT_LIST_PAGE } from '@/lib/client-list-size';
import {
  countClientsSearch,
  countClientsTotal,
  enrichClientsByIds,
  findSimilarClients,
  getClientPickerOption,
  listClientPickerInitial,
  listClientsPage,
  searchClientPicker,
  searchClientsPage,
} from '@/lib/clients-list-page';
import type { ClientListRow, ClientOption } from '@/lib/types';

export async function loadClientsPage(
  offset: number,
  limit = CLIENT_LIST_PAGE,
  query?: string,
): Promise<{ rows: ClientListRow[]; total: number; exact: boolean; nextOffset: number }> {
  const q = query?.trim() ?? '';
  if (q.length >= 2) {
    const page = await searchClientsPage(q, offset, limit);
    const nextOffset = offset + page.rows.length;
    return { rows: page.rows, total: nextOffset, exact: false, nextOffset };
  }
  // Más páginas también sin COUNT: el total exacto ya se pidió al abrir, o llega detrás.
  const page = await listClientsPage(offset, limit, { enrich: false });
  const nextOffset = offset + page.rows.length;
  return { rows: page.rows, total: page.total, exact: page.exact, nextOffset };
}

export async function countClientSearch(query: string): Promise<number | null> {
  return countClientsSearch(query);
}

export async function countClientTotal(): Promise<number | null> {
  return countClientsTotal();
}

/** Completa la página ya visible (próxima cita, última visita, bonos, tratamientos). */
export async function enrichClientList(ids: string[]): Promise<ClientListRow[]> {
  return enrichClientsByIds(ids);
}

export async function loadSimilarClients(name: string, phone: string): Promise<ClientOption[]> {
  return findSimilarClients(name, phone);
}

export async function loadClientPickerSearch(query: string): Promise<ClientOption[]> {
  return searchClientPicker(query);
}

export async function loadClientPickerInitial(limit = 40): Promise<ClientOption[]> {
  return listClientPickerInitial(limit);
}

export async function loadClientPickerById(id: string): Promise<ClientOption | null> {
  return getClientPickerOption(id);
}
