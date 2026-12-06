'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { generateServiceWaTemplates, saveLeadTemplate, type ServiceWaRow } from '@/app/actions/leads';
import { defaultServiceWaTemplate } from '@/lib/leads';

export default function ServiceWaTemplates({
  services,
  needsMigration,
}: {
  services: ServiceWaRow[];
  needsMigration: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(needsMigration ? 'Falta aplicar la migración de plantillas por servicio.' : null);
  const [openId, setOpenId] = useState<string | null>(services[0]?.id ?? null);
  const [pending, start] = useTransition();

  const generate = () => {
    setNote(null);
    start(async () => {
      const res = await generateServiceWaTemplates();
      if (!res.ok) {
        setNote(res.error);
        return;
      }
      setNote(res.created ? `Generadas ${res.created}.` : 'Ya estaban todas.');
      router.refresh();
    });
  };

  return (
    <section id="plantillas-servicio" className="mt-6 border-t border-surface-soft pt-6">
      <h2 className="text-body font-bold text-ink">Plantillas por servicio</h2>
      <p className="mt-1 text-label leading-snug text-ink-2">
        Una por tratamiento. Generar escribe el texto de las que aún no tienen. Luego se editan aquí, y al escribir a un lead se puede cambiar.
        Comodines: {'{{nombre}}'} {'{{centro}}'}.
      </p>
      <button
        type="button"
        disabled={pending || needsMigration || services.length === 0}
        onClick={generate}
        className="mt-3 min-h-[44px] rounded-pill bg-ink px-4 text-label font-bold text-white disabled:opacity-50"
      >
        {pending ? 'Generando…' : 'Generar las que faltan'}
      </button>
      {note && <p className="mt-2 text-label font-semibold text-ink-2">{note}</p>}
      <ul className="mt-4 overflow-hidden rounded-row border border-surface-line">
        {services.map(service => (
          <ServiceRow
            key={service.id}
            service={service}
            open={openId === service.id}
            onToggle={() => setOpenId(current => (current === service.id ? null : service.id))}
          />
        ))}
      </ul>
    </section>
  );
}

function ServiceRow({
  service,
  open,
  onToggle,
}: {
  service: ServiceWaRow;
  open: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const [body, setBody] = useState(service.body ?? '');
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    setNote(null);
    start(async () => {
      const res = await saveLeadTemplate({ scope: 'service', serviceId: service.id, body });
      setNote(res.ok ? 'Guardada.' : res.error);
      if (res.ok) router.refresh();
    });
  };

  const panelId = `wa-panel-${service.id}`;

  return (
    <li className="border-b border-surface-line last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-[48px] w-full items-center gap-2 px-4 text-left"
      >
        <ChevronDown
          size={18}
          strokeWidth={2.4}
          className={`shrink-0 text-ink-3 transition ${open ? '' : '-rotate-90'}`}
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate text-label font-bold text-ink">{service.name}</span>
      </button>
      {open && (
        <div id={panelId} className="px-4 pb-4">
          <textarea
            id={`wa-${service.id}`}
            value={body}
            onChange={e => setBody(e.target.value)}
            rows={3}
            placeholder={defaultServiceWaTemplate(service.name)}
            aria-label={`Plantilla de ${service.name}`}
            className="w-full rounded-field bg-surface-soft px-4 py-3 text-[16px] font-medium outline-none"
          />
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="mt-2 min-h-[44px] rounded-pill bg-surface-soft px-4 text-label font-bold text-ink disabled:opacity-50"
          >
            {pending ? 'Guardando…' : 'Guardar'}
          </button>
          {note && (
            <p className={`mt-1 text-label font-semibold ${note === 'Guardada.' ? 'text-ink-2' : 'text-danger-fg'}`}>
              {note}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
