import { projects } from '@/lib/clients/projects'
import type { AiDeliveryReportQuery } from '@/types/reporting'
import { Callout } from '@/design-system/data/callout'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'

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
      <Callout tone="negative" role="alert" label="Project choices unavailable">
        {result.error.message}
      </Callout>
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
        <span className="text-fg-muted text-caption font-medium">Project</span>
        <NativeSelect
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
        </NativeSelect>
      </label>
      <Button type="submit">Apply filters</Button>
    </form>
  )
}
