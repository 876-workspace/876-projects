import { AppError } from '@876/ui/app-error'
import { Button } from '@876/ui/button'
import { projects } from '@/lib/clients/projects'
import type { AiDeliveryReportQuery } from '@/types/reporting'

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
      <AppError
        title="Project choices unavailable"
        error={result.error}
        variant="banner"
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
      <label className="space-y-1 text-sm">
        Project
        <select
          name="projectId"
          defaultValue={period.projectId ?? ''}
          className="border-input bg-background block h-9 rounded-md border px-3 text-sm"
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
        </select>
      </label>
      <Button type="submit">Apply filters</Button>
    </form>
  )
}
