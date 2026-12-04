import type { AccessContext } from '@876/projects/shared/core/access/index'

import { Callout } from '@/design-system/data/callout'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { reportUnavailableReason } from '../report-access'
import { loadReportViews } from '../saved/load'
import { RetryButton } from '../viewer/retry-button'
import { centerReportOf, CUSTOM_REPORTS } from './catalog'
import { ReportsCenter } from './reports-center'

function Failed({ message }: { message: string }) {
  return (
    <Callout
      tone="negative"
      role="alert"
      label="Reports could not be loaded"
      action={<RetryButton />}
    >
      {message}
    </Callout>
  )
}

export async function ReportsCenterData({
  orgId,
  userId,
  access,
}: {
  orgId: string
  userId: string
  access: AccessContext
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <Failed message="Your organization Membership could not be verified." />
    )
  const result = await projects.reports.definitions(orgId, {
    actorMembershipId,
  })
  if (result.error) return <Failed message={result.error.message} />

  const definitions = result.data.data.filter(
    (definition) => !reportUnavailableReason(access, definition)
  )
  const reports = [
    ...definitions.map(centerReportOf),
    ...CUSTOM_REPORTS.filter(
      (report) =>
        !reportUnavailableReason(access, {
          permission: report.permission,
          requires: { modules: report.modules },
        })
    ),
  ]
  const views = await loadReportViews(orgId, userId, access)
  return (
    <>
      {views.error !== null ? (
        <Callout
          tone="negative"
          role="alert"
          label="Pinned and saved reports could not be loaded"
          action={<RetryButton />}
        >
          {views.error}
        </Callout>
      ) : null}
      <ReportsCenter
        reports={reports}
        pinnableKeys={
          views.data ? definitions.map((definition) => definition.key) : []
        }
        views={views.data ?? undefined}
      />
    </>
  )
}
