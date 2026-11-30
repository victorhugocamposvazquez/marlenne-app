'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import LeadAdLightbox from '@/components/leads/LeadAdLightbox';
import LeadAdPicture from '@/components/leads/LeadAdPicture';
import type { LeadAdInCampaignStats } from '@/lib/leads-campaign-merge';
import { leadAdTitle } from '@/lib/leads';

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

export type LeadsCampaignAdDetailCtx = {
  campaignName: string;
  adsetName: string;
  ad: LeadAdInCampaignStats;
};

export default function LeadsCampaignAdDetail({
  ctx,
  onClose,
}: {
  ctx: LeadsCampaignAdDetailCtx;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(false);
  const title = leadAdTitle(ctx.ad.headline, ctx.ad.adName);
  const photo = ctx.ad.thumbnailUrl?.trim() || null;

  return (
  <>
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-ink/80 backdrop-blur-sm"
      role="dialog"
      aria-modal
      aria-label="Detalle del anuncio"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"
          aria-label="Cerrar"
        >
          <X size={22} strokeWidth={2.4} />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[13px] font-semibold text-white/90">
          {ctx.campaignName} · {ctx.adsetName}
        </p>
        <span className="w-10 shrink-0" aria-hidden />
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-lg overflow-hidden rounded-row bg-surface-card">
          <div className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-3">Anuncio activo</p>
            <h2 className="mt-1 text-h2 font-bold leading-snug tracking-[-.02em] text-ink">{title}</h2>
            {ctx.ad.body?.trim() && (
              <p className="mt-2 text-body font-medium leading-snug text-ink-2">{ctx.ad.body.trim()}</p>
            )}
          </div>

          {photo ? (
            <button
              type="button"
              onClick={() => setZoom(true)}
              className="relative block w-full text-left"
              aria-label="Ampliar creatividad"
            >
              <LeadAdPicture src={photo} className="aspect-[4/5] w-full object-cover" />
              <span className="pointer-events-none absolute bottom-3 right-3 rounded-pill bg-ink/75 px-3 py-1.5 text-[12px] font-bold text-white">
                Toca para zoom
              </span>
            </button>
          ) : (
            <p className="border-t border-surface-line px-4 py-8 text-center text-label font-medium text-ink-3">
              Sin imagen guardada. Llegará con el siguiente lead de este anuncio.
            </p>
          )}

          <dl className="grid grid-cols-2 gap-3 border-t border-surface-line p-4 text-caption">
            <div>
              <dt className="font-semibold text-ink-3">Leads</dt>
              <dd className="font-bold text-ink">{ctx.ad.total}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink-3">Sin tocar</dt>
              <dd className="font-bold text-ink">{ctx.ad.none}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink-3">Llamados</dt>
              <dd className="font-bold text-ink">{ctx.ad.call}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink-3">WhatsApp</dt>
              <dd className="font-bold text-ink">{ctx.ad.whatsapp}</dd>
            </div>
            {ctx.ad.converted > 0 && (
              <div className="col-span-2">
                <dt className="font-semibold text-ink-3">Clientas</dt>
                <dd className="font-bold text-ink">{ctx.ad.converted}</dd>
              </div>
            )}
            <div className="col-span-2">
              <dt className="font-semibold text-ink-3">Último lead (periodo)</dt>
              <dd className="font-bold text-ink">{fmt(ctx.ad.lastAt)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>

    {zoom && photo && <LeadAdLightbox src={photo} onClose={() => setZoom(false)} />}
  </>
  );
}