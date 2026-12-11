import Link from 'next/link';
import { headers } from 'next/headers';
import { ChevronRight, HeartHandshake } from 'lucide-react';
import { listRecalls } from '@/lib/queries';
import { countMyPasskeys } from '@/app/actions/webauthn';
import { listTasksForHoy } from '@/app/actions/tasks';
import { countUntouchedLeads } from '@/app/actions/leads';
import { tasksDueTodayOrOverdue } from '@/lib/tasks';
import EmptyState from '@/components/ui/EmptyState';
import HoyTasksBlock from '@/components/hoy/HoyTasksBlock';
import RecallCard from '@/components/hoy/RecallCard';
import PasskeySetupBanner from '@/components/PasskeySetupBanner';

/** Tareas, leads y «por volver»: no bloquean las citas del día. */
export default async function HoyLater({
  cabin,
  todayKey,
}: {
  cabin: boolean;
  todayKey: string;
}) {
  const ua = headers().get('user-agent') ?? '';
  const [recalls, passkeyCount, todayTasks, untouchedLeads] = await Promise.all([
    cabin ? Promise.resolve([]) : listRecalls(6),
    countMyPasskeys(),
    listTasksForHoy().then(rows => tasksDueTodayOrOverdue(rows, todayKey)),
    cabin ? Promise.resolve(0) : countUntouchedLeads(),
  ]);

  return (
    <>
      {!cabin && untouchedLeads > 0 && (
        <Link
          href="/leads"
          className="mb-4 flex items-center justify-between rounded-row bg-[#F2F2F7] px-4 py-3.5 no-underline"
        >
          <span>
            <span className="block text-body font-bold text-ink">
              {untouchedLeads === 1 ? '1 lead sin tocar' : `${untouchedLeads} leads sin tocar`}
            </span>
            <span className="mt-0.5 block text-label text-ink-2">De los anuncios. Ábrelos en Leads.</span>
          </span>
          <ChevronRight size={18} strokeWidth={2.2} className="text-ink-3" />
        </Link>
      )}

      <PasskeySetupBanner ua={ua} hasPasskeys={passkeyCount > 0} />

      <HoyTasksBlock tasks={todayTasks} />

      {!cabin && (
        <>
          <h2 className="mb-1 mt-5 text-body-lg font-bold tracking-[-.02em]">Por volver</h2>
          <p className="mb-2.5 text-label font-medium text-ink-2">
            Última visita hace 3–17 semanas y sin cita. WhatsApp o dar hueco.
          </p>
          <div className="flex flex-col gap-2.5 pb-2.5">
            {recalls.length === 0 && (
              <EmptyState icon={HeartHandshake} title="Nadie pendiente de volver." hint="Cuando alguna clienta lleve tiempo sin venir, saldrá aquí." />
            )}
            {recalls.map(r => <RecallCard key={r.client_id} row={r} />)}
          </div>
        </>
      )}
    </>
  );
}
