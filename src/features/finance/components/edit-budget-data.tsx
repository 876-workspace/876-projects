import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { BudgetForm } from './budget-form.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The budget could not be loaded"
      >
        {budgetResult.error?.message ?? 'The budget could not be loaded.'}
      </Callout>
    )

  return (
    <div className="flex flex-col gap-4">
      {billingResult.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some budget form data could not be loaded"
        >
          {billingResult.error.message}
        </Callout>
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
