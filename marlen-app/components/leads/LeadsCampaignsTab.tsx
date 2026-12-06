'use client';

import { useEffect, useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown, Megaphone } from 'lucide-react';
import {
  listLeadCampaignStats,
  type LeadCampaignReconnectReason,
} from '@/app/actions/leads-campaigns';
import type { LeadCampaignTree } from '@/lib/leads-campaign-merge';
import {
  LEAD_CAMPAIGN_PERIODS,
  parseLeadCampaignPeriod,
  type LeadCampaignPeriod,
} from '@/lib/leads-campaign-period';
import LeadsCampaignAdDetail, { type LeadsCampaignAdDetailCtx } from '@/components/leads/LeadsCampaignAdDetail';
import EmptyState from '@/components/ui/EmptyState';
import { shallowSet } from '@/hooks/useShallowQuery';

function fmt(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ActivePulse({ label }: { label: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5" title={label} aria-label={label}>
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-70" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#16A34A]" />
      </span>
      <span className="text-micro font-bold uppercase tracking-wide text-[#16A34A]">Activo</span>
    </span>
  );
}

function MetricsLine({ slice }: { slice: { total: number; none: number; call: number; whatsapp: number; converted: number } }) {
  return (
    <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-caption font-semibold text-ink-2">
      <span>{slice.total} leads</span>
      <span>·</span>
      <span>{slice.none} sin tocar</span>
      <span>·</span>
      <span>{slice.call} llamados</span>
      <span>·</span>
      <span>{slice.whatsapp} WA</span>
      {slice.converted > 0 && (
        <>
          <span>·</span>
          <span>{slice.converted} clientas</span>
        </>
      )}
    </span>
  );
}

export default function LeadsCampaignsTab({
  initialPeriod,
  initialCampaigns,
  initialNeedsReconnect,
  initialReconnectReason,
  initialMetaError,
}: {
  initialPeriod: LeadCampaignPeriod;
  initialCampaigns: LeadCampaignTree[];
  initialNeedsReconnect: boolean;
  initialReconnectReason: LeadCampaignReconnectReason;
  initialMetaError: boolean;
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [needsReconnect, setNeedsReconnect] = useState(initialNeedsReconnect);
  const [reconnectReason, setReconnectReason] = useState(initialReconnectReason);
  const [metaError, setMetaError] = useState(initialMetaError);
  const [openCamp, setOpenCamp] = useState<string | null>(initialCampaigns[0]?.campaignId ?? null);
  const [openAdset, setOpenAdset] = useState<string | null>(null);
  const [adDetail, setAdDetail] = useState<LeadsCampaignAdDetailCtx | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (initialCampaigns.length > 0 || initialNeedsReconnect || initialMetaError) return;
    let alive = true;
    void listLeadCampaignStats(initialPeriod).then(res => {
      if (!alive) return;
      setCampaigns(res.campaigns);
      setNeedsReconnect(res.needsReconnect);
      setReconnectReason(res.reconnectReason);
      setMetaError(res.metaError);
      setOpenCamp(res.campaigns[0]?.campaignId ?? null);
      setOpenAdset(null);
    });
    return () => { alive = false; };
  }, [initialCampaigns.length, initialMetaError, initialNeedsReconnect, initialPeriod]);

  const load = (next: LeadCampaignPeriod) => {
    setPeriod(next);
    start(async () => {
      const res = await listLeadCampaignStats(next);
      setCampaigns(res.campaigns);
      setNeedsReconnect(res.needsReconnect);
      setReconnectReason(res.reconnectReason);
      setMetaError(res.metaError);
      setOpenCamp(res.campaigns[0]?.campaignId ?? null);
      setOpenAdset(null);
      shallowSet({ section: 'campaigns', period: next === '7d' ? null : next });
    });
  };

  return (
    <>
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
          Solo anuncios <span className="font-bold text-[#16A34A]">activos</span> en Meta. Los leads del periodo van debajo de cada anuncio (pueden ser 0).
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-6 pb-fab pt-1" data-no-pull>
        {pending && campaigns.length === 0 && !needsReconnect && (
          <p className="mt-4 text-label font-medium text-ink-2">Cargando…</p>
        )}

        {needsReconnect && (
          <EmptyState
            icon={Megaphone}
            title={
              reconnectReason === 'account'
                ? 'Falta la cuenta publicitaria en Meta.'
                : 'Falta permiso de anuncios (ads_read).'
            }
            hint={
              reconnectReason === 'account'
                ? 'La página está conectada, pero no vimos cuenta publicitaria. En Ajustes → Leads pulsa Actualizar conexión y comprueba que tu usuario administra anuncios.'
                : 'En Ajustes → Leads pulsa Actualizar conexión. En Facebook acepta el permiso de leer anuncios (ads_read).'
            }
            action={(
              <Link
                href="/ajustes/leads"
                className="text-label font-bold text-v-d underline"
              >
                Ajustes → Leads → Actualizar conexión
              </Link>
            )}
          />
        )}

        {!needsReconnect && metaError && (
          <EmptyState
            icon={Megaphone}
            title="No pudimos leer la cuenta publicitaria."
            hint="Revisa que la cuenta siga vinculada y que el token no haya caducado. Reconecta si hace falta."
            action={(
              <Link href="/ajustes/leads" className="text-label font-bold text-v-d underline">
                Ajustes → Leads
              </Link>
            )}
          />
        )}

        {!pending && !needsReconnect && !metaError && campaigns.length === 0 && (
          <EmptyState
            icon={Megaphone}
            title="Ningún anuncio activo ahora mismo."
            hint="En Meta solo se listan campañas, conjuntos y anuncios con estado ACTIVE."
          />
        )}

        {campaigns.map(camp => {
          const campOpen = openCamp === camp.campaignId;
          return (
            <article key={camp.campaignId} className="mt-2 rounded-row bg-surface-soft p-3.5">
              <button
                type="button"
                className="flex w-full items-start gap-2 text-left"
                onClick={() => setOpenCamp(campOpen ? null : camp.campaignId)}
              >
                <ChevronDown
                  size={18}
                  className={`mt-0.5 shrink-0 text-ink-3 transition ${campOpen ? '' : '-rotate-90'}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-body font-bold text-ink">{camp.campaignName}</span>
                    <ActivePulse label="Campaña activa en Meta" />
                  </span>
                  <MetricsLine slice={camp} />
                  {camp.lastAt && (
                    <span className="mt-1 block text-micro font-medium text-ink-3">
                      Último lead en periodo: {fmt(camp.lastAt)}
                    </span>
                  )}
                </span>
              </button>

              {campOpen && camp.adsets.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-surface-line pt-3 pl-1">
                  {camp.adsets.map(adset => {
                    const adsetKey = `${camp.campaignId}:${adset.adsetId}`;
                    const adsetOpen = openAdset === adsetKey;
                    return (
                      <li key={adsetKey} className="rounded-row bg-surface-card p-2.5">
                        <button
                          type="button"
                          className="flex w-full items-start gap-2 text-left"
                          onClick={() => setOpenAdset(adsetOpen ? null : adsetKey)}
                        >
                          <ChevronDown
                            size={16}
                            className={`mt-0.5 shrink-0 text-ink-3 transition ${adsetOpen ? '' : '-rotate-90'}`}
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-label font-bold text-ink">{adset.adsetName}</span>
                              <ActivePulse label="Conjunto activo en Meta" />
                            </span>
                            <MetricsLine slice={adset} />
                          </span>
                        </button>

                        {adsetOpen && (
                          <ul className="mt-2 space-y-2 border-t border-surface-line pt-2">
                            {adset.ads.map(ad => (
                              <li key={ad.adId}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdDetail({
                                      campaignName: camp.campaignName,
                                      adsetName: adset.adsetName,
                                      ad,
                                    })
                                  }
                                  className="flex w-full gap-3 rounded-row bg-surface-soft p-2 text-left active:opacity-90"
                                  aria-label={`Ver anuncio ${ad.adName}`}
                                >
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
                                    <p className="flex flex-wrap items-center gap-2">
                                      <span className="truncate text-label font-bold text-ink">{ad.adName}</span>
                                      <ActivePulse label="Anuncio activo en Meta" />
                                    </p>
                                    <MetricsLine slice={ad} />
                                    {ad.lastAt ? (
                                      <p className="mt-0.5 text-micro font-medium text-ink-3">
                                        Último lead: {fmt(ad.lastAt)}
                                      </p>
                                    ) : (
                                      <p className="mt-0.5 text-micro font-medium text-ink-3">
                                        Sin leads en este periodo
                                      </p>
                                    )}
                                  </div>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </div>
    {adDetail && (
      <LeadsCampaignAdDetail ctx={adDetail} onClose={() => setAdDetail(null)} />
    )}
    </>
  );
}