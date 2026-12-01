import { notFound } from 'next/navigation'

import { CloneGoalForm } from '@/features/projects/components/clone-goal-form'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The goal could not be loaded"
      >
        {result.error?.message ?? 'The goal could not be loaded.'}
      </Callout>
    )

  return <CloneGoalForm goal={result.data} />
}
