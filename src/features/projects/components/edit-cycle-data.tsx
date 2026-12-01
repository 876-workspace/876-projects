import { notFound } from 'next/navigation'

import { CycleForm } from '@/features/projects/components/cycle-form'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function EditCycleData({
  orgId,
  cycleId,
}: {
  orgId: string
  cycleId: string
}) {
  const [cycleResult, projectList] = await Promise.all([
    projects.cycles.retrieve(orgId, decodeURIComponent(cycleId)),
    projects.projects.list(orgId, { limit: 100 }),
  ])

  if (cycleResult.error?.code === 'projects/cycle-not-found') notFound()
  if (cycleResult.error || !cycleResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The cycle could not be loaded"
      >
        {cycleResult.error?.message ?? 'The cycle could not be loaded.'}
      </Callout>
    )

  return (
    <div className="space-y-4">
      {projectList.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some cycle form data could not be loaded"
        >
          {projectList.error.message}
        </Callout>
      ) : null}
      <CycleForm
        mode="edit"
        cycle={cycleResult.data}
        projects={projectList.data?.data ?? []}
      />
    </div>
  )
}
