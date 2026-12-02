import { projects } from '@/lib/clients/projects'
import { BudgetForm } from './budget-form.js'
import { Callout } from '@/design-system/data/callout'

export async function NewBudgetData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const decoded = decodeURIComponent(projectId)
  const billingResult = await projects.projectBilling.retrieve(orgId, decoded)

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
        mode="create"
        projectId={decoded}
        currency={billingResult.data?.currency ?? 'USD'}
      />
    </div>
  )
}
