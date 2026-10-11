import Link from 'next/link'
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
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
        <label key={field.key} className="flex flex-col gap-1">
          <span className="text-fg-muted text-[11.5px] font-medium">
            {field.label}
          </span>
          <ProjectsInput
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
        <span className="text-fg-muted text-[11.5px] font-medium">Project</span>
        <ProjectsNativeSelect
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
        </ProjectsNativeSelect>
      </label>
      {projectOptions.error ? (
        <ProjectsNotice
          title="Project choices unavailable"
          description={projectOptions.error.message}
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
        <label key={field.key} className="flex flex-col gap-1">
          <span className="text-fg-muted text-[11.5px] font-medium">
            {field.label}
          </span>
          <ProjectsNativeSelect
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
          </ProjectsNativeSelect>
        </label>
      ))}
      <div className="flex items-end gap-4">
        <ProjectsButton type="submit">Apply filters</ProjectsButton>
        <Link
          className="focus-visible:outline-info rounded-sm pb-2 text-[12.5px] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          href="/reports/delivery"
        >
          Clear
        </Link>
      </div>
    </form>
  )
}
