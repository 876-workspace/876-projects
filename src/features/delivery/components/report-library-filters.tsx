import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import {
  EXECUTION_REPORT_KINDS,
  EXECUTION_REPORT_STATUSES,
  EXECUTION_ROLES,
  REPORT_RESULTS,
} from '@876/projects/contracts'
import {
  DELIVERY_MODELS,
  DELIVERY_HARNESSES,
} from '@876/projects/delivery-catalog'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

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
      action="/reports/runs"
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
        <label key={field.key} className="flex flex-col gap-1">
          <span className="text-fg-muted text-caption font-medium">
            {field.label}
          </span>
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
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">Project</span>
        <NativeSelect
          name="projectId"
          defaultValue={value('projectId')}
          className="w-full"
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
        </NativeSelect>
      </label>
      {projectOptions.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Project choices unavailable"
        >
          {projectOptions.error.message}
        </Callout>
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
        { key: 'result', label: 'Result', options: REPORT_RESULTS },
      ].map((field) => (
        <label key={field.key} className="flex flex-col gap-1">
          <span className="text-fg-muted text-caption font-medium">
            {field.label}
          </span>
          <NativeSelect
            name={field.key}
            defaultValue={value(field.key)}
            className="w-full"
          >
            <option value="">All</option>
            {field.options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </NativeSelect>
        </label>
      ))}
      <div className="flex items-end gap-4">
        <Button type="submit">Apply filters</Button>
        <Link
          className="focus-visible:outline-info text-small rounded-sm pb-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          href="/reports/runs"
        >
          Clear
        </Link>
      </div>
    </form>
  )
}
