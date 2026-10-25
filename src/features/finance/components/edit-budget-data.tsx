import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { BudgetForm } from './budget-form.js'

export async function EditBudgetData({
  orgId,
  projectId,
  budgetId,
}: {
  orgId: string
  projectId: string
  budgetId: string
}) {
  const decodedProject = decodeURIComponent(projectId)
  const [budgetResult, billingResult] = await Promise.all([
    projects.budgets.retrieve(
      orgId,
      decodedProject,
      decodeURIComponent(budgetId)
    ),
    projects.projectBilling.retrieve(orgId, decodedProject),
  ])

  if (budgetResult.error?.code === 'projects/budget-not-found') notFound()
  if (budgetResult.error || !budgetResult.data)
    return (
      <ProjectsNotice
        title="The budget could not be loaded"
        description={
          budgetResult.error?.message ?? 'The budget could not be loaded.'
        }
      />
    )

  return (
    <div className="flex flex-col gap-4">
      {billingResult.error ? (
        <ProjectsNotice
          title="Some budget form data could not be loaded"
          description={billingResult.error.message}
        />
      ) : null}
      <BudgetForm
        mode="edit"
        projectId={decodedProject}
        budget={budgetResult.data}
        currency={billingResult.data?.currency ?? 'USD'}
      />
    </div>
  )
}
