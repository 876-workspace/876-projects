import { CycleForm } from '@/features/projects/components/cycle-form'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function NewCycleData() {
  const { orgId } = await requireProjectsContext()
  const projectList = await projects.projects.list(orgId, { limit: 100 })

  return (
    <div className="space-y-4">
      {projectList.error ? (
        <ProjectsNotice
          title="Some cycle form data could not be loaded"
          description={projectList.error.message}
        />
      ) : null}
      <CycleForm mode="create" projects={projectList.data?.data ?? []} />
    </div>
  )
}
