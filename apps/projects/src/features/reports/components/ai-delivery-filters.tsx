import { projects } from '@/lib/clients/projects'
import type { AiDeliveryReportQuery } from '@/types/reporting'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function AiDeliveryFilters({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const result = await projects.projects.list(orgId)
  if (result.error)
    return (
      <ProjectsNotice
        title="Project choices unavailable"
        description={result.error.message}
      />
    )

  return (
    <form
      action="/reports/ai-delivery"
      method="get"
      className="flex flex-wrap items-end gap-3"
      aria-label="Analytics filters"
    >
      <input type="hidden" name="from" value={period.from} />
      <input type="hidden" name="to" value={period.to} />
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">Project</span>
        <ProjectsNativeSelect
          name="projectId"
          defaultValue={period.projectId ?? ''}
          className="min-w-48"
        >
          <option value="">All projects</option>
          {period.projectId &&
          !result.data.data.some(
            (project) => project.id === period.projectId
          ) ? (
            <option value={period.projectId}>Selected project</option>
          ) : null}
          {result.data.data.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </ProjectsNativeSelect>
      </label>
      <ProjectsButton type="submit">Apply filters</ProjectsButton>
    </form>
  )
}
