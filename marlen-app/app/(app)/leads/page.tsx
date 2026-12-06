import LeadsView from '@/components/leads/LeadsView';

export const dynamic = 'force-dynamic';
import { listLeadGroupNames, listLeadsPage, listTrashedLeads } from '@/app/actions/leads';
import { listLeadCampaignStats } from '@/app/actions/leads-campaigns';
import { leadsDesk } from '@/lib/leads-desk';
import { parseLeadCampaignPeriod } from '@/lib/leads-campaign-period';

export default async function LeadsPage({
  searchParams,
}: {
  searchParams?: { period?: string; section?: string };
}) {
  const { on, listGroup, me } = await leadsDesk();
  if (!on) {
    return (
      <div className="flex flex-1 flex-col justify-center px-6">
        <h1 className="text-h1 font-bold tracking-[-.03em]">Leads</h1>
        <p className="mt-2 max-w-[360px] text-body font-medium text-ink-2">
          Esta función no está activada para el centro. La enciende el equipo de Marlén desde OPS.
        </p>
      </div>
    );
  }
  const isAdmin = me.role === 'admin';
  const period = parseLeadCampaignPeriod(searchParams?.period ?? null);
  const wantCampaigns = isAdmin && searchParams?.section === 'campaigns';
  const [page, groupNames, trash, campaignStats] = await Promise.all([
    listLeadsPage(),
    listLeadGroupNames(listGroup),
    listTrashedLeads(),
    wantCampaigns
      ? listLeadCampaignStats(period)
      : Promise.resolve({
          period,
          campaigns: [],
          needsReconnect: false,
          reconnectReason: null,
          metaError: false,
        }),
  ]);
  return (
    <LeadsView
      leads={page.rows}
      hasMore={page.hasMore}
      listGroup={listGroup}
      groupNames={groupNames}
      trashLeads={trash.rows}
      trashHasMore={trash.hasMore}
      isAdmin={isAdmin}
      initialCampaigns={campaignStats.campaigns}
      initialCampaignPeriod={campaignStats.period}
      initialCampaignsNeedsReconnect={campaignStats.needsReconnect}
      initialCampaignsReconnectReason={campaignStats.reconnectReason}
      initialCampaignsMetaError={campaignStats.metaError}
    />
  );
}