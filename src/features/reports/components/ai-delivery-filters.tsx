import type { ReactNode } from 'react'
import { projects } from '@/lib/clients/projects'
import type { AiDeliveryReportQuery } from '@/types/reporting'
import { aiDeliveryExportHref } from '../report-query.js'
import { CsvExportLink } from './csv-export-link.js'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { Callout } from '@/design-system/data/callout'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'

export async function AiDeliveryFilters({
  orgId,
  period,
  periodNav,
}: {
  orgId: string
  period: AiDeliveryReportQuery
  periodNav?: ReactNode
}) {
  const result = await projects.projects.list(orgId)
  const overviewExport = (
    <CsvExportLink
      href={aiDeliveryExportHref('overview', period)}
      download="ai-delivery-overview.csv"
      label="Export"
    />
  )

  if (result.error)
    return (
      <>
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>AI runs</PageTitle>
            <p className="sr-only">Execution, orchestration, and result analytics for the selected period.</p>
          </PageHeader.Title>
          <PageHeader.Controls>
            {
            <>
              {periodNav}
              {overviewExport}
            </>
          }
          </PageHeader.Controls>
        </PageHeader.Root>
        <div className="mb-4">
          <Callout
            tone="negative"
            role="alert"
            label="Project choices unavailable"
          >
            {result.error.message}
          </Callout>
        </div>
      </>
    )

  const clearHref = `/reports/ai-delivery?from=${period.from}&to=${period.to}`
  const selectedProject = period.projectId
    ? result.data.data.find((project) => project.id === period.projectId)
    : undefined

  const chips: ActiveFilterChip[] = period.projectId
    ? [
        {
          id: 'projectId',
          field: 'Project',
          value: selectedProject?.name ?? 'Selected project',
          removeHref: clearHref,
          removeLabel: 'Remove project filter',
        },
      ]
    : []

  return (
    <PageHeader.Root>
      <PageHeader.Title>
        <PageTitle>AI runs</PageTitle>
        <p className="sr-only">Execution, orchestration, and result analytics for the selected period.</p>
      </PageHeader.Title>
      <PageHeader.Controls>
        {
        <>
          <ListFilterMenu
            label="Filter"
            activeCount={chips.length}
            clearHref={chips.length > 0 ? clearHref : undefined}
          >
            <form
              action="/reports/ai-delivery"
              method="get"
              className="grid gap-3"
              aria-label="Analytics filters"
            >
              <input type="hidden" name="from" value={period.from} />
              <input type="hidden" name="to" value={period.to} />
              <FilterField label="Project">
                <NativeSelect
                  name="projectId"
                  defaultValue={period.projectId ?? ''}
                  className="w-full"
                >
                  <option value="">All projects</option>
                  {period.projectId && !selectedProject ? (
                    <option value={period.projectId}>Selected project</option>
                  ) : null}
                  {result.data.data.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>
              <div className="flex justify-end">
                <Button type="submit" size="sm">
                  Apply filters
                </Button>
              </div>
            </form>
          </ListFilterMenu>
          {periodNav}
          {overviewExport}
        </>
      }
        {
        chips.length > 0 ? (
          <ActiveFilterChips chips={chips} clearHref={clearHref} />
        ) : undefined
      }
      </PageHeader.Controls>
    </PageHeader.Root>
  )
}
