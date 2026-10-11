import { Suspense } from 'react'

import { formatDateInput, todaySeconds } from '@/lib/date-input'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { parseTemplatePreviewQuery } from '../template-preview-query'
import type { TemplatePreviewQuery } from '@/types/templates'
import { FromTemplateForm } from './from-template-form'
import { TemplatePreviewData } from './template-preview-data'

import type { FromTemplateSearch } from '@/types/templates'

export async function FromTemplateData({
  orgId,
  search,
}: {
  orgId: string
  search: FromTemplateSearch
}) {
  const listResult = await projects.projectTemplates.list(orgId)
  const templates = listResult.data?.data ?? []
  const query: TemplatePreviewQuery | null = parseTemplatePreviewQuery(search)

  return (
    <div className="flex flex-col gap-5">
      {listResult.error ? (
        <ProjectsNotice
          title="Templates could not be loaded"
          description={listResult.error.message}
        />
      ) : null}

      <FromTemplateForm
        templates={templates.map((template) => ({
          id: template.id,
          key: template.key,
          name: template.name,
        }))}
        initial={{
          templateId: query?.templateId ?? '',
          start: query
            ? formatDateInput(query.startDate)
            : formatDateInput(todaySeconds()),
          include: query?.include ?? {
            includeWorkItems: true,
            includeDependencies: true,
            includeBudgets: true,
          },
        }}
      />

      {query === null ? (
        <section aria-label="Preview" className="max-w-3xl text-[12.5px]">
          <h2 className="text-fg font-medium">Preview</h2>
          <p className="text-fg-muted mt-1">
            Choose a template and a start date to preview the project it
            creates.
          </p>
        </section>
      ) : (
        <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
          <TemplatePreviewData
            orgId={orgId}
            templateId={query.templateId}
            startDate={query.startDate}
            include={query.include}
          />
        </Suspense>
      )}
    </div>
  )
}
