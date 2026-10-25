import Link from 'next/link'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/components/dropdown-menu'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { FROM_TEMPLATE_PATH } from '../template-preview-query.js'
import { TemplatePreviewData } from './template-preview-data.js'
import { ProjectsTemplateSummary } from './template-summary.js'
import { TemplateStartForm } from './template-start-form.js'
import { TemplateVersionTable } from './template-version-table.js'
import { formatDateInput, parseDateInput, todaySeconds } from '@/lib/date-input'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export async function TemplateDetailData({
  orgId,
  templateId,
  start,
}: {
  orgId: string
  templateId: string
  start: string | undefined
}) {
  const [templateResult, versionsResult] = await Promise.all([
    projects.projectTemplates.retrieve(orgId, templateId),
    projects.projectTemplates.versions(orgId, templateId),
  ])

  if (templateResult.error?.code === 'projects/template-not-found') notFound()
  if (templateResult.error || !templateResult.data)
    return (
      <ProjectsNotice
        title="The template could not be loaded"
        description={
          templateResult.error?.message ?? 'The template could not be loaded.'
        }
      />
    )

  const template = templateResult.data
  const basePath = `/settings/templates/${encodeURIComponent(template.id)}`
  const startDate = parseDateInput(start ?? '') ?? todaySeconds()

  return (
    <div className="flex flex-col gap-5">
      <DropdownMenu>
        <ProjectsPageHeader
          title={template.name}
          actions={
            <>
              <ProjectsButton
                href={`${FROM_TEMPLATE_PATH}?templateId=${encodeURIComponent(template.id)}&start=${formatDateInput(startDate)}`}
              >
                Use
              </ProjectsButton>
              <DropdownMenuTrigger
                aria-label="More actions"
                title="More actions"
                className="border-line bg-surface hover:bg-surface-2 focus-visible:outline-info inline-flex size-8 cursor-pointer items-center justify-center rounded-[9px] border focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <MoreHorizontalIcon aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
            </>
          }
        />
        <ProjectsMenuContent align="end">
          <ProjectsMenuItem render={<Link href={`${basePath}/edit`} />}>
            Edit
          </ProjectsMenuItem>
        </ProjectsMenuContent>
      </DropdownMenu>

      {versionsResult.error ? (
        <ProjectsNotice
          title="The versions could not be loaded"
          description={versionsResult.error.message}
        />
      ) : null}

      <ProjectsTemplateSummary template={template} />
      <TemplateVersionTable versions={versionsResult.data?.data ?? []} />

      <TemplateStartForm
        basePath={basePath}
        startDate={formatDateInput(startDate)}
      />

      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <TemplatePreviewData
          orgId={orgId}
          templateId={template.id}
          startDate={startDate}
          include={{
            includeWorkItems: true,
            includeDependencies: true,
            includeBudgets: true,
          }}
        />
      </Suspense>
    </div>
  )
}
