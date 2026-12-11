import { Suspense } from 'react';
import ClientasView from '@/components/clienta/ClientasView';
import { CLIENT_LIST_PAGE, listClientsPage } from '@/lib/clients-list-page';
import { requireCompany } from '@/lib/require-session';

async function ClientasFull({ alta }: { alta: boolean }) {
  const { rows, total } = await listClientsPage(0, CLIENT_LIST_PAGE);
  return (
    <ClientasView
      initialClients={rows}
      initialTotal={total}
      initialAlta={alta}
    />
  );
}

export default async function ClientasPage({ searchParams }: { searchParams: { alta?: string } }) {
  const alta = searchParams.alta === '1';
  const [, light] = await Promise.all([
    requireCompany(),
    listClientsPage(0, CLIENT_LIST_PAGE, { enrich: false }),
  ]);

  return (
    <Suspense fallback={(
      <ClientasView
        initialClients={light.rows}
        initialTotal={light.total}
        initialAlta={alta}
      />
    )}
    >
      <ClientasFull alta={alta} />
    </Suspense>
  );
}
