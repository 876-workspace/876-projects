import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { BudgetVarianceTable } from './budget-variance-table'

export async function BudgetVarianceData({
  orgId,
  period,
}: {
  orgId: string
  period: ReportPeriod
}) {
  const result = await projects.reports.budgetVariance(orgId, {
    from: period.from,
    to: period.to,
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
