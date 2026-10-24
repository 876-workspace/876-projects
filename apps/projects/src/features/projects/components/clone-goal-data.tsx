import { notFound } from 'next/navigation'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { CloneGoalForm } from '@/features/projects/components/clone-goal-form'
import { projects } from '@/lib/clients/projects'

export async function CloneGoalData({
  orgId,
  goalId,
}: {
  orgId: string
  goalId: string
}) {
  const result = await projects.goals.retrieve(orgId, goalId)

  if (result.error?.code === 'projects/goal-not-found') notFound()
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The goal could not be loaded"
        description={
          result.error?.message ?? 'The goal could not be loaded.'
        }
      />
    )

  return <CloneGoalForm goal={result.data} />
}
