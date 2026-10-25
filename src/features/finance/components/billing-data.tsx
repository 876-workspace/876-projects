import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { BillingForm } from './billing-form.js'

export async function BillingData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const decoded = decodeURIComponent(projectId)
  const billingResult = await projects.projectBilling.retrieve(orgId, decoded)

  if (
    billingResult.error &&
    billingResult.error.code !== 'projects/billing-not-found' &&
    billingResult.error.code !== 'projects/project-billing-not-found'
  )
    return (
      <ProjectsNotice
        title="Billing settings could not be loaded"
        description={billingResult.error.message}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      {billingResult.error ? (
        <ProjectsNotice
          title="No billing configuration was found"
          description={billingResult.error.message}
        />
      ) : null}
      <BillingForm projectId={decoded} billing={billingResult.data ?? null} />
    </div>
  )
}
