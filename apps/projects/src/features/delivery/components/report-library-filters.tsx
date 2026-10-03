import Link from 'next/link'
import { Input } from '@876/ui/input'
import { Button } from '@876/ui/button'
import { AppError } from '@876/ui/app-error'
import { projects } from '@/lib/clients/projects'
import {
  EXECUTION_REPORT_KINDS,
  EXECUTION_REPORT_STATUSES,
  EXECUTION_ROLES,
  REPORT_OUTCOMES,
} from '@876/projects/contracts'
import {
  DELIVERY_MODELS,
  DELIVERY_HARNESSES,
} from '@876/projects/delivery-catalog'

export async function ReportLibraryFilters({
  orgId,
  searchParams,
}: {
  orgId: string
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [query, projectOptions] = await Promise.all([
    searchParams,
    projects.projects.list(orgId),
  ])
  const value = (key: string) =>
    typeof query[key] === 'string' ? query[key] : ''
  return (
    <form
      action="/reports/delivery"
      method="get"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      aria-label="Report filters"
    >
      {[
        { key: 'q', label: 'Search', type: 'search', max: 300 },
        { key: 'modelKey', label: 'Model', type: 'text', max: 200 },
        { key: 'harnessKey', label: 'Harness', type: 'text', max: 200 },
        { key: 'modelProviderKey', label: 'Provider', type: 'text', max: 200 },
        { key: 'routeKey', label: 'Route', type: 'text', max: 200 },
        { key: 'from', label: 'Submitted from (UTC)', type: 'date' },
        { key: 'to', label: 'Submitted through (UTC)', type: 'date' },
      ].map((field) => (
        <label key={field.key} className="space-y-1 text-sm">
          {field.label}
          <Input
            name={field.key}
            type={field.type}
            maxLength={field.max}
            defaultValue={value(field.key)}
            list={
              field.key === 'modelKey' || field.key === 'harnessKey'
                ? field.key
                : undefined
            }
          />
        </label>
      ))}
      <label className="space-y-1 text-sm">
        Project
        <select
          name="projectId"
          defaultValue={value('projectId')}
          className="border-input bg-background block h-9 w-full rounded-md border px-3 text-sm"
        >
          <option value="">All projects</option>
          {value('projectId') &&
          !projectOptions.data?.data.some(
            (project) => project.id === value('projectId')
          ) ? (
            <option value={value('projectId')}>Selected project</option>
          ) : null}
          {projectOptions.data?.data.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      {projectOptions.error ? (
        <AppError
          title="Project choices unavailable"
          error={projectOptions.error}
          variant="banner"
        />
      ) : null}
      <datalist id="modelKey">
        {DELIVERY_MODELS.map((model) => (
          <option key={model.key} value={model.key}>
            {model.name}
          </option>
        ))}
      </datalist>
      <datalist id="harnessKey">
        {DELIVERY_HARNESSES.map((harness) => (
          <option key={harness.key} value={harness.key}>
            {harness.name}
          </option>
        ))}
      </datalist>
      {[
        { key: 'role', label: 'Role', options: EXECUTION_ROLES },
        { key: 'kind', label: 'Kind', options: EXECUTION_REPORT_KINDS },
        {
          key: 'status',
          label: 'Report status',
          options: EXECUTION_REPORT_STATUSES,
        },
        { key: 'outcome', label: 'Outcome', options: REPORT_OUTCOMES },
      ].map((field) => (
        <label key={field.key} className="space-y-1 text-sm">
          {field.label}
          <select
            name={field.key}
            defaultValue={value(field.key)}
            className="border-input bg-background block h-9 w-full rounded-md border px-3 text-sm"
          >
            <option value="">All</option>
            {field.options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="flex items-end gap-4">
        <Button type="submit">Apply filters</Button>
        <Link className="text-sm underline" href="/reports/delivery">
          Clear
        </Link>
      </div>
    </form>
  )
}
