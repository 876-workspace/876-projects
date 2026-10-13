import { notFound } from 'next/navigation'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { CloneMilestoneForm } from '@/features/projects/components/clone-milestone-form'
import { projects } from '@/lib/clients/projects'

export async function CloneMilestoneData({
  orgId,
  milestoneId,
}: {
  orgId: string
  milestoneId: string
}) {
  const result = await projects.milestones.retrieve(orgId, milestoneId)

  if (result.error?.code === 'projects/milestone-not-found') notFound()
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The milestone could not be loaded"
        description={
          result.error?.message ?? 'The milestone could not be loaded.'
        }
      />
    )

  return <CloneMilestoneForm milestone={result.data} />
}
