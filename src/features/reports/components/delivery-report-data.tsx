import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DeliveryReportView } from './delivery-report-view.js'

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
      <ProjectsNotice
        title="The delivery report could not be loaded"
        description="Your organization Membership could not be verified."
      />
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
      <ProjectsNotice
        title="The delivery report could not be loaded"
        description={
          reportResult.error?.message ??
          'The delivery report could not be loaded.'
        }
      />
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
