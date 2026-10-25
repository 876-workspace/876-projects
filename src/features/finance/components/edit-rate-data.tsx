import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { RateForm } from './rate-form.js'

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
      <ProjectsNotice
        title="The rate could not be loaded"
        description={
          rateResult.error?.message ?? 'The rate could not be loaded.'
        }
      />
    )

  return (
    <RateForm
      mode="edit"
      projectId={decodedProject}
      rate={rateResult.data}
    />
  )
}
