import { notFound } from 'next/navigation'

import { CycleForm } from '@/features/projects/components/cycle-form'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
      <ProjectsNotice
        title="The cycle could not be loaded"
        description={
          cycleResult.error?.message ?? 'The cycle could not be loaded.'
        }
      />
    )

  return (
    <div className="space-y-4">
      {projectList.error ? (
        <ProjectsNotice
          title="Some cycle form data could not be loaded"
          description={projectList.error.message}
        />
      ) : null}
      <CycleForm
        mode="edit"
        cycle={cycleResult.data}
        projects={projectList.data?.data ?? []}
      />
    </div>
  )
}
