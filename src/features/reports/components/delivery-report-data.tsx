import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { DeliveryReportView } from './delivery-report-view.js'
import { Callout } from '@/design-system/data/callout'

export async function DeliveryReportData({
  orgId,
  userId,
  period,
  projectId,
  unit,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
  projectId?: string
  unit?: string
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The delivery report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const [reportResult, projectsResult, unitsResult] = await Promise.all([
    projects.reports.delivery(orgId, {
      from: period.from,
      to: period.to,
      projectId,
      unit,
      actorMembershipId,
    }),
    projects.projects.list(orgId, { limit: 100 }),
    projectId
      ? projects.releaseUnits.list(orgId, projectId)
      : Promise.resolve(null),
  ])

  if (reportResult.error || !reportResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The delivery report could not be loaded"
      >
        {reportResult.error?.message ??
          'The delivery report could not be loaded.'}
      </Callout>
    )

  const projectOptions = (projectsResult.data?.data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
  }))

  const unitOptions = (unitsResult?.data?.items ?? []).map((u) => ({
    id: u.id,
    label: u.packageName || u.tagPrefix,
  }))

  return (
    <DeliveryReportView
      report={reportResult.data}
      projects={projectOptions}
      units={unitOptions}
      selectedProjectId={projectId}
      selectedUnit={unit}
    />
  )
}
