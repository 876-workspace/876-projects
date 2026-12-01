import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { BudgetVarianceTable } from './budget-variance-table.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The budget variance report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const result = await projects.reports.budgetVariance(orgId, {
    from: period.from,
    to: period.to,
    actorMembershipId,
  })

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The budget variance report could not be loaded"
      >
        {result.error?.message ??
          'The budget variance report could not be loaded.'}
      </Callout>
    )

  return <BudgetVarianceTable report={result.data} />
}
