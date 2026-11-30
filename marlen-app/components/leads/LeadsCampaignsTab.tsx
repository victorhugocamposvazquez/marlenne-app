'use client';

import { useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown, Megaphone } from 'lucide-react';
import { listLeadCampaignStats } from '@/app/actions/leads-campaigns';
import type { LeadCampaignAggregate } from '@/lib/leads-campaign-stats';
import {
  LEAD_CAMPAIGN_PERIODS,
  parseLeadCampaignPeriod,
  type LeadCampaignPeriod,
} from '@/lib/leads-campaign-period';
import type { LeadsListGroup } from '@/lib/leads-list-group';
import EmptyState from '@/components/ui/EmptyState';
import { shallowSet } from '@/hooks/useShallowQuery';

function fmt(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function inboxHref(group: string, listGroup: LeadsListGroup) {
  const p = new URLSearchParams();
  p.set('section', 'inbox');
  if (listGroup === 'ad') p.set('ad', group);
  else p.set('campaign', group);
  return `/leads?${p.toString()}`;
}

export default function LeadsCampaignsTab({
  listGroup,
  initialPeriod,
  initialCampaigns,
}: {
  listGroup: LeadsListGroup;
  initialPeriod: LeadCampaignPeriod;
  initialCampaigns: LeadCampaignAggregate[];
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [open, setOpen] = useState<string | null>(initialCampaigns[0]?.campaignName ?? null);
  const [pending, start] = useTransition();

  const load = (next: LeadCampaignPeriod) => {
    setPeriod(next);
    start(async () => {
      const res = await listLeadCampaignStats(next);
      setCampaigns(res.campaigns);
      setOpen(res.campaigns[0]?.campaignName ?? null);
      shallowSet({ section: 'campaigns', period: next === '7d' ? null : next });
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap gap-2 px-6 pb-2 pt-1">
        <div className="flex rounded-pill bg-track p-0.5">
          {LEAD_CAMPAIGN_PERIODS.map(p => (
            <button
              key={p.id}
              type="button"
              disabled={pending}
              onClick={() => load(p.id)}
              className={`h-9 rounded-pill px-3.5 text-[13px] font-bold disabled:opacity-50 ${
                period === p.id ? 'bg-ink text-white' : 'text-ink-2'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="w-full text-caption font-medium text-ink-3">
          Gasto y estado en Meta: fase 2. Aquí solo leads registrados en Marlén.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-6 pb-fab pt-1" data-no-pull>
        {pending && campaigns.length === 0 && (
          <p className="mt-4 text-label font-medium text-ink-2">Cargando…</p>
        )}
        {!pending && campaigns.length === 0 && (
          <EmptyState
            icon={Megaphone}
            title="Ninguna campaña con leads en este periodo."
            hint="Importa desde Facebook en Ajustes → Leads, o amplía el periodo."
            action={(
              <Link href="/ajustes/leads" className="text-label font-bold text-v-d underline">
                Ir a Ajustes → Leads
              </Link>
            )}
          />
        )}

        {campaigns.map(camp => {
          const expanded = open === camp.campaignName;
          const filterName = listGroup === 'ad' && camp.ads[0]
            ? camp.ads[0].adName
            : camp.campaignName;
          return (
            <article key={`${camp.campaignId ?? ''}:${camp.campaignName}`} className="mt-2 rounded-row bg-surface-soft p-3.5">
              <button
                type="button"
                className="flex w-full items-start gap-2 text-left"
                onClick={() => setOpen(expanded ? null : camp.campaignName)}
              >
                <ChevronDown
                  size={18}
                  className={`mt-0.5 shrink-0 text-ink-3 transition ${expanded ? '' : '-rotate-90'}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-bold text-ink">{camp.campaignName}</span>
                  <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-caption font-semibold text-ink-2">
                    <span>{camp.total} leads</span>
                    <span>·</span>
                    <span>{camp.none} sin tocar</span>
                    <span>·</span>
                    <span>{camp.call} llamados</span>
                    <span>·</span>
                    <span>{camp.whatsapp} WA</span>
                    {camp.converted > 0 && (
                      <>
                        <span>·</span>
                        <span>{camp.converted} clientas</span>
                      </>
                    )}
                  </span>
                  <span className="mt-1 block text-micro font-medium text-ink-3">
                    Primer lead en Marlén: {fmt(camp.activeSince)} · Último en periodo: {fmt(camp.lastAt)}
                  </span>
                </span>
              </button>

              <Link
                href={inboxHref(filterName, listGroup)}
                className="mt-2 inline-block text-caption font-bold text-v-d underline"
              >
                Ver en la bandeja
              </Link>

              {expanded && camp.ads.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-surface-line pt-3">
                  {camp.ads.map(ad => (
                    <li key={`${ad.adId ?? ad.adName}`} className="flex gap-3 rounded-row bg-surface-card p-2.5">
                      {ad.thumbnailUrl ? (
                        <Image
                          src={ad.thumbnailUrl}
                          alt=""
                          width={52}
                          height={52}
                          unoptimized
                          className="h-[52px] w-[52px] shrink-0 rounded-row border border-surface-line object-cover"
                        />
                      ) : (
                        <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-row bg-track text-ink-3">
                          <Megaphone size={18} aria-hidden />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-label font-bold text-ink">{ad.adName}</p>
                        <p className="text-micro font-semibold text-ink-2">
                          {ad.total} · {ad.none} sin tocar · {ad.call} llam. · {ad.whatsapp} WA
                        </p>
                        <Link
                          href={inboxHref(
                            listGroup === 'ad' ? ad.adName : camp.campaignName,
                            listGroup,
                          )}
                          className="mt-0.5 inline-block text-micro font-bold text-v-d underline"
                        >
                          Bandeja
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}