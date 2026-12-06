import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { salonAgendaFeaturesFromRow, type SalonAgendaFeatures } from '@/lib/salon-features';

export type SalonSnap = {
  name: string;
  waConfirmTemplate: string | null;
  features: SalonAgendaFeatures;
  leads: boolean;
  leadsListGroup: string | null;
};

const EMPTY: SalonSnap = {
  name: 'Tu centro',
  waConfirmTemplate: null,
  features: salonAgendaFeaturesFromRow(null),
  leads: false,
  leadsListGroup: null,
};

function fromRow(row: Record<string, unknown> | null): SalonSnap {
  if (!row) return EMPTY;
  const template = typeof row.wa_confirm_template === 'string' ? row.wa_confirm_template.trim() : '';
  return {
    name: typeof row.name === 'string' && row.name ? row.name : EMPTY.name,
    waConfirmTemplate: template || null,
    features: salonAgendaFeaturesFromRow(row),
    leads: row.feature_leads === true,
    leadsListGroup: typeof row.leads_list_group === 'string' ? row.leads_list_group : null,
  };
}

/** Una lectura del centro por petición. La comparten sesión, leads y la agenda. */
export const loadSalonSnap = cache(async (salonId: string): Promise<SalonSnap> => {
  try {
    const sb = createClient();
    const full = await sb
      .from('salons')
      .select('name, wa_confirm_template, feature_leads, feature_appt_payment, feature_overdue_appts, leads_list_group')
      .eq('id', salonId)
      .maybeSingle();
    if (!full.error) return fromRow((full.data ?? null) as Record<string, unknown> | null);
    if (!/wa_confirm_template|feature_leads|feature_appt_payment|feature_overdue|leads_list_group/i.test(full.error.message)) {
      return EMPTY;
    }
    const again = await sb.from('salons').select('name').eq('id', salonId).maybeSingle();
    return { ...EMPTY, name: (again.data?.name as string | undefined) || EMPTY.name };
  } catch {
    return EMPTY;
  }
});
