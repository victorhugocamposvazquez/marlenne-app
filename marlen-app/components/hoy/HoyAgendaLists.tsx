'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, UserRound } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import HoyApptRow from '@/components/hoy/HoyApptRow';
import { updateStatus } from '@/lib/agenda-write';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';
import { fmt, minutesOfDay, madridNow } from '@/lib/time';
import type { StatusId } from '@/lib/categories';
import type { AgendaAppt } from '@/lib/types';

export default function HoyAgendaLists({
  appointments,
  cabin,
  markOverdue,
}: {
  appointments: AgendaAppt[];
  cabin: boolean;
  markOverdue: boolean;
}) {
  const [overrides, setOverrides] = useState<Record<string, StatusId>>({});
  const toast = useToast();

  useEffect(() => {
    setOverrides(prev => {
      let changed = false;
      const next = { ...prev };
      for (const appt of appointments) {
        if (next[appt.id] && next[appt.id] === appt.status) {
          delete next[appt.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [appointments]);

  const rows = appointments.map(appt => {
    const status = overrides[appt.id];
    return status ? { ...appt, status } : appt;
  });
  const live = rows.filter(appt => appt.status === 'curso');
  const nowMin = madridNow().h * 60 + madridNow().min;
  const pending = rows
    .filter(appt => appt.status === 'prog')
    .sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
  const overdue = markOverdue
    ? pending.filter(appt => minutesOfDay(appt.starts_at) + 10 < nowMin)
    : [];
  const next = (markOverdue
    ? pending.filter(appt => minutesOfDay(appt.starts_at) + 10 >= nowMin)
    : pending
  ).slice(0, 6);

  const apply = (id: string, status: StatusId) => {
    setOverrides(current => ({ ...current, [id]: status }));
    void updateStatus(createClient(), id, status).then(result => {
      if (result.ok) return;
      setOverrides(current => {
        const nextOverrides = { ...current };
        delete nextOverrides[id];
        return nextOverrides;
      });
      toast(result.error ?? 'No se ha podido cambiar la cita', 'err');
    });
  };

  return (
    <>
      {live.length > 0 && (
        <>
          <div className="mb-2.5 flex items-center gap-[7px]">
            <span className="h-2 w-2 animate-pulseDot rounded-full bg-ok" />
            <h2 className="text-body-lg font-bold tracking-[-.02em]">En cabina ahora</h2>
          </div>
          <div className="mb-[22px] flex flex-col gap-2.5">
            {live.map(appt => <LiveRow key={appt.id} appt={appt} cabin={cabin} />)}
          </div>
        </>
      )}

      {overdue.length > 0 && (
        <>
          <h2 className="mb-2.5 text-body-lg font-bold tracking-[-.02em]">Citas sin llegar</h2>
          <div className="mb-[22px] grid grid-cols-1 gap-2.5 min-[1024px]:grid-cols-2">
            {overdue.map(appt => (
              <HoyApptRow key={appt.id} appt={appt} late cabin={cabin} onStatus={status => apply(appt.id, status)} />
            ))}
          </div>
        </>
      )}

      <h2 className="mb-2.5 text-body-lg font-bold tracking-[-.02em]">Siguientes</h2>
      <div className="flex flex-col gap-2.5 pb-2.5">
        {next.length === 0 && overdue.length === 0 && (
          <EmptyState icon={CalendarCheck} title="No quedan citas pendientes hoy." />
        )}
        {next.length === 0 && overdue.length > 0 && (
          <EmptyState title="Las que faltan están arriba, con retraso." />
        )}
        {next.map(appt => (
          <HoyApptRow key={appt.id} appt={appt} cabin={cabin} onStatus={status => apply(appt.id, status)} />
        ))}
      </div>
    </>
  );
}

function LiveRow({ appt, cabin }: { appt: AgendaAppt; cabin: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-row bg-ok-bg p-4">
      <div className="min-w-0 flex-1">
        <div className="text-body font-bold tracking-[-.01em]">{appt.client_label}</div>
        <div className="text-caption font-semibold text-ok-fg">
          {appt.service_name} · termina {fmt(minutesOfDay(appt.ends_at))}
        </div>
      </div>
      {cabin && appt.client_id && (
        <Link
          href={`/clientas/${appt.client_id}`}
          aria-label={`Ficha de ${appt.client_label}`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-pill bg-white text-ink transition motion-safe:active:scale-[.96]"
        >
          <UserRound size={16} strokeWidth={2.2} />
        </Link>
      )}
      <Link
        href={appt.client_id ? `/agenda?appt=${appt.id}&close=1` : `/agenda?appt=${appt.id}`}
        className="grid min-h-[44px] shrink-0 place-items-center rounded-icon bg-ok px-3.5 text-label font-bold text-white transition motion-safe:active:scale-[.97]"
      >
        Terminar
      </Link>
    </div>
  );
}
