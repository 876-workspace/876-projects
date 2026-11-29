import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { BudgetForm } from './budget-form.js'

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
        <ProjectsNotice
          title="Some budget form data could not be loaded"
          description={billingResult.error.message}
        />
      ) : null}
      <BudgetForm
        mode="create"
        projectId={decoded}
        currency={billingResult.data?.currency ?? 'USD'}
      />
    </div>
  )
}
