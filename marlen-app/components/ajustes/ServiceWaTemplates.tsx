'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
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
      <ul className="mt-4 flex flex-col gap-4">
        {services.map(service => (
          <ServiceRow key={service.id} service={service} />
        ))}
      </ul>
    </section>
  );
}

function ServiceRow({ service }: { service: ServiceWaRow }) {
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

  return (
    <li>
      <label className="block text-label font-bold text-ink" htmlFor={`wa-${service.id}`}>
        {service.name}
      </label>
      <textarea
        id={`wa-${service.id}`}
        value={body}
        onChange={e => setBody(e.target.value)}
        rows={3}
        placeholder={defaultServiceWaTemplate(service.name)}
        aria-label={`Plantilla de ${service.name}`}
        className="mt-1 w-full rounded-field bg-surface-soft px-4 py-3 text-[16px] font-medium outline-none"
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
    </li>
  );
}
