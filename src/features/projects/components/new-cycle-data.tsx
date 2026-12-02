import { CycleForm } from '@/features/projects/components/cycle-form'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function NewCycleData() {
  const { orgId } = await requireProjectsContext()
  const projectList = await projects.projects.list(orgId, { limit: 100 })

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
      <CycleForm mode="create" projects={projectList.data?.data ?? []} />
    </div>
  )
}
