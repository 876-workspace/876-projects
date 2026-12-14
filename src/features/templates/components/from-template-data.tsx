import { Suspense } from 'react'

import { formatDateInput, todaySeconds } from '@/lib/date-input'
import { projects } from '@/lib/clients/projects'

import { parseTemplatePreviewQuery } from '../template-preview-query.js'
import type { TemplatePreviewQuery } from '@/types/templates'
import { FromTemplateForm } from './from-template-form.js'
import { TemplatePreviewData } from './template-preview-data.js'

import type { FromTemplateSearch } from '@/types/templates'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'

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
        <Callout
          tone="negative"
          role="alert"
          label="Templates could not be loaded"
        >
          {listResult.error.message}
        </Callout>
      ) : null}

      <FromTemplateForm
        templates={templates.map((template) => ({
          id: template.id,
          key: template.key,
          name: template.teamId ? `${template.name} (Team)` : template.name,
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
        <div className="max-w-3xl">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Preview
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-fg-muted text-small mt-1">
                Choose a template and a start date to preview the project it
                creates.
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Suspense fallback={<Skeleton className="h-64" />}>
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
