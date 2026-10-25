import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { BudgetVarianceTable } from './budget-variance-table.js'

export async function BudgetVarianceData({
  orgId,
  userId,
  period,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <ProjectsNotice
        title="The budget variance report could not be loaded"
        description="Your organization Membership could not be verified."
      />
    )

  const result = await projects.reports.budgetVariance(orgId, {
    from: period.from,
    to: period.to,
    actorMembershipId,
  })

  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The budget variance report could not be loaded"
        description={
          result.error?.message ??
          'The budget variance report could not be loaded.'
        }
      />
    )

  return <BudgetVarianceTable report={result.data} />
}
