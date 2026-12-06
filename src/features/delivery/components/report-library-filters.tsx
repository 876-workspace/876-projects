import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import {
  EXECUTION_REPORT_KINDS,
  EXECUTION_REPORT_STATUSES,
  EXECUTION_ROLES,
  REPORT_RESULTS,
} from '@876/projects/contracts'
import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'

export async function ReportLibraryFilters({
  orgId,
  searchParams,
}: {
  orgId: string
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [query, projectOptions, catalogModels, catalogHarnesses] =
    await Promise.all([
      searchParams,
      projects.projects.list(orgId),
      projects.delivery.catalog.models(orgId, { limit: 200 }),
      projects.delivery.catalog.harnesses(orgId, { limit: 200 }),
    ])
  const value = (key: string) =>
    typeof query[key] === 'string' ? query[key] : ''

  const projectItems = projectOptions.data?.data ?? []
  const modelItems = catalogModels.data?.data ?? []
  const harnessItems = catalogHarnesses.data?.data ?? []
  const chipFields: UrlFilterField[] = [
    { kind: 'text', paramKey: 'q', label: 'Search' },
    {
      kind: 'select',
      paramKey: 'projectId',
      label: 'Project',
      options: projectItems.map((p) => ({ value: p.id, label: p.name })),
    },
    { kind: 'text', paramKey: 'modelKey', label: 'Model' },
    { kind: 'text', paramKey: 'harnessKey', label: 'Harness' },
    { kind: 'text', paramKey: 'modelProviderKey', label: 'Provider' },
    { kind: 'text', paramKey: 'routeKey', label: 'Route' },
    { kind: 'date', paramKey: 'from', label: 'From' },
    { kind: 'date', paramKey: 'to', label: 'To' },
    {
      kind: 'select',
      paramKey: 'role',
      label: 'Role',
      options: EXECUTION_ROLES.map((r) => ({ value: r, label: r })),
    },
    {
      kind: 'select',
      paramKey: 'kind',
      label: 'Kind',
      options: EXECUTION_REPORT_KINDS.map((k) => ({ value: k, label: k })),
    },
    {
      kind: 'select',
      paramKey: 'status',
      label: 'Status',
      options: EXECUTION_REPORT_STATUSES.map((s) => ({ value: s, label: s })),
    },
    {
      kind: 'select',
      paramKey: 'result',
      label: 'Result',
      options: REPORT_RESULTS.map((r) => ({ value: r, label: r })),
    },
  ]

  const { chips, clearHref } = buildActiveFilterChips(
    '/reports/runs',
    query,
    chipFields
  )

  return (
    <>
      <ResourceToolbar
        title="Execution reports"
        description="Submission history across all dates, newest first."
        controls={
          <ListFilterMenu
            label="Filter"
            activeCount={chips.length}
            clearHref={clearHref}
            contentClassName="w-[min(26rem,calc(100vw-2rem))]"
          >
            <form
              action="/reports/runs"
              method="get"
              className="grid gap-3"
              aria-label="Report filters"
            >
              {[
                { key: 'q', label: 'Search', type: 'search', max: 300 },
                { key: 'modelKey', label: 'Model', type: 'text', max: 200 },
                { key: 'harnessKey', label: 'Harness', type: 'text', max: 200 },
                {
                  key: 'modelProviderKey',
                  label: 'Provider',
                  type: 'text',
                  max: 200,
                },
                { key: 'routeKey', label: 'Route', type: 'text', max: 200 },
                { key: 'from', label: 'Submitted from (UTC)', type: 'date' },
                { key: 'to', label: 'Submitted through (UTC)', type: 'date' },
              ].map((field) => (
                <FilterField key={field.key} label={field.label}>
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
                </FilterField>
              ))}
              <FilterField label="Project">
                <NativeSelect
                  name="projectId"
                  defaultValue={value('projectId')}
                  className="w-full"
                >
                  <option value="">All projects</option>
                  {value('projectId') &&
                  !projectItems.some(
                    (project) => project.id === value('projectId')
                  ) ? (
                    <option value={value('projectId')}>Selected project</option>
                  ) : null}
                  {projectItems.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>
              <datalist id="modelKey">
                {modelItems.map((model) => (
                  <option key={model.key} value={model.key}>
                    {model.name}
                  </option>
                ))}
              </datalist>
              <datalist id="harnessKey">
                {harnessItems.map((harness) => (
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
                <FilterField key={field.key} label={field.label}>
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
                </FilterField>
              ))}
              <div className="border-line flex items-center justify-between gap-3 border-t pt-3">
                <Button type="submit" size="sm">
                  Apply filters
                </Button>
                <Link
                  className="text-fg-muted hover:text-fg text-caption font-medium underline-offset-4 hover:underline"
                  href="/reports/runs"
                >
                  Clear
                </Link>
              </div>
            </form>
          </ListFilterMenu>
        }
        filters={
          chips.length > 0 ? (
            <ActiveFilterChips chips={chips} clearHref={clearHref} />
          ) : undefined
        }
      />
      {projectOptions.error ? (
        <div className="mb-4">
          <Callout
            tone="negative"
            role="alert"
            label="Project choices unavailable"
          >
            {projectOptions.error.message}
          </Callout>
        </div>
      ) : null}
    </>
  )
}
