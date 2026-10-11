import { notFound } from 'next/navigation'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ClonePhaseForm } from '@/features/projects/components/clone-phase-form'
import { projects } from '@/lib/clients/projects'

export async function ClonePhaseData({
  orgId,
  phaseId,
}: {
  orgId: string
  phaseId: string
}) {
  const result = await projects.milestones.retrieve(orgId, phaseId)

  if (result.error?.code === 'projects/milestone-not-found') notFound()
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The phase could not be loaded"
        description={result.error?.message ?? 'The phase could not be loaded.'}
      />
    )

  return <ClonePhaseForm phase={result.data} />
}
