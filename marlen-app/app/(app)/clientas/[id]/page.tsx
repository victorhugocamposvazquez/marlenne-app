import { notFound } from 'next/navigation';
import ClientaFicha from '@/components/clienta/ClientaFicha';
import { requireCompany } from '@/lib/require-session';
import { getClient, listClientAppointments, listConsents, listSalonPackTemplates, listServices } from '@/lib/queries';

export default async function ClientaPage({
  params, searchParams,
}: {
  params: { id: string };
  searchParams: { tab?: string; editar?: string };
}) {
  const meP = requireCompany();
  const [me, data, appointments, consents, templates, services] = await Promise.all([
    meP,
    getClient(params.id),
    listClientAppointments(params.id),
    listConsents(params.id),
    meP.then(who => (who.role === 'admin' || who.role === 'reception' ? listSalonPackTemplates() : [])),
    listServices(),
  ]);
  const canEdit = me.role === 'admin' || me.role === 'reception';
  const { client, treatments, packs, clientPhotos } = data;
  if (!client) notFound();

  return (
    <ClientaFicha
      client={client}
      treatments={treatments}
      clientPhotos={clientPhotos}
      packs={packs}
      templates={templates}
      services={services}
      appointments={appointments}
      consents={consents}
      canEdit={canEdit}
      initialTab={searchParams.tab}
      initialEdit={searchParams.editar === '1'}
    />
  );
}
