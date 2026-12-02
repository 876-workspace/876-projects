import type { ReactNode } from 'react'
import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { previousPeriodOf } from '../dashboard-metrics'
import { DeliveryReportView } from './delivery-report-view.js'
import { CsvExportLink } from './csv-export-link.js'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'

export async function DeliveryReportData({
  orgId,
  userId,
  period,
  projectId,
  unit,
  title,
  description,
  exportHref,
  periodNav,
  subnav,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
  projectId?: string
  unit?: string
  title?: string
  description?: string
  exportHref?: string
  periodNav?: ReactNode
  subnav?: ReactNode
}) {
  const fallbackChrome = title ? (
    <>
      <ResourceToolbar
        title={title}
        description={description}
        controls={
          <>
            {periodNav}
            {exportHref ? (
              <CsvExportLink href={exportHref} download="delivery-report.csv" />
            ) : null}
          </>
        }
      />
      {subnav ? <div className="mb-5 flex flex-col gap-5">{subnav}</div> : null}
    </>
  ) : null

  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <>
        {fallbackChrome}
        <Callout
          tone="negative"
          role="alert"
          label="The delivery report could not be loaded"
        >
          Your organization Membership could not be verified.
        </Callout>
      </>
    )

  const prev = previousPeriodOf(period)
  const [reportResult, previousResult, projectsResult, unitsResult] =
    await Promise.all([
      projects.reports.delivery(orgId, {
        from: period.from,
        to: period.to,
        projectId,
        unit,
        actorMembershipId,
      }),
      prev
        ? projects.reports.delivery(orgId, {
            from: prev.from,
            to: prev.to,
            projectId,
            unit,
            actorMembershipId,
          })
        : Promise.resolve(null),
      projects.projects.list(orgId, { limit: 100 }),
      projectId
        ? projects.releaseUnits.list(orgId, projectId)
        : Promise.resolve(null),
    ])

  if (reportResult.error || !reportResult.data)
    return (
      <>
        {fallbackChrome}
        <Callout
          tone="negative"
          role="alert"
          label="The delivery report could not be loaded"
        >
          {reportResult.error?.message ??
            'The delivery report could not be loaded.'}
        </Callout>
      </>
    )

  const previousReport =
    previousResult && !previousResult.error && previousResult.data
      ? previousResult.data
      : null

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
      previousReport={previousReport}
      projects={projectOptions}
      units={unitOptions}
      selectedProjectId={projectId}
      selectedUnit={unit}
      title={title}
      description={description}
      exportHref={exportHref}
      periodNav={periodNav}
      subnav={subnav}
    />
  )
}
