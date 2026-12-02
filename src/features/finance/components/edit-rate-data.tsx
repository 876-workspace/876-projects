import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { RateForm } from './rate-form.js'
import { Callout } from '@/design-system/data/callout'

export async function EditRateData({
  orgId,
  projectId,
  rateId,
}: {
  orgId: string
  projectId: string
  rateId: string
}) {
  const decodedProject = decodeURIComponent(projectId)
  const rateResult = await projects.rates.retrieve(
    orgId,
    decodedProject,
    decodeURIComponent(rateId)
  )

  if (rateResult.error?.code === 'projects/rate-not-found') notFound()
  if (rateResult.error || !rateResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The rate could not be loaded"
      >
        {rateResult.error?.message ?? 'The rate could not be loaded.'}
      </Callout>
    )

  return (
    <RateForm mode="edit" projectId={decodedProject} rate={rateResult.data} />
  )
}
