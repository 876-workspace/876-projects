import { projects } from '@/lib/clients/projects'
import { BillingForm } from './billing-form.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="Billing settings could not be loaded"
      >
        {billingResult.error.message}
      </Callout>
    )

  return (
    <div className="flex flex-col gap-4">
      {billingResult.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="No billing configuration was found"
        >
          {billingResult.error.message}
        </Callout>
      ) : null}
      <BillingForm projectId={decoded} billing={billingResult.data ?? null} />
    </div>
  )
}
