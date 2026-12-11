import ClientasView from '@/components/clienta/ClientasView';
import { CLIENT_LIST_FIRST, listClientsPage } from '@/lib/clients-list-page';
import { requireCompany } from '@/lib/require-session';

export default async function ClientasPage({ searchParams }: { searchParams: { alta?: string } }) {
  const alta = searchParams.alta === '1';
  const [, light] = await Promise.all([
    requireCompany(),
    listClientsPage(0, CLIENT_LIST_FIRST, { enrich: false }),
  ]);

  return (
    <ClientasView
      initialClients={light.rows}
      initialTotal={light.total}
      initialExact={light.exact}
      initialAlta={alta}
    />
  );
}
