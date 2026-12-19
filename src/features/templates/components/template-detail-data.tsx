import Link from 'next/link'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import {
  DocumentDuplicateIcon,
  MoreHorizontalIcon,
} from '@/components/ui/icons'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { FROM_TEMPLATE_PATH } from '../template-preview-query.js'
import { TemplatePreviewData } from './template-preview-data.js'
import { ProjectsTemplateSummary } from './template-summary.js'
import { TemplateStartForm } from './template-start-form.js'
import { TemplateVersionTable } from './template-version-table.js'
import { formatDateInput, parseDateInput, todaySeconds } from '@/lib/date-input'
import { projects } from '@/lib/clients/projects'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Skeleton } from '@/design-system/data/skeleton'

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
      <Callout
        tone="negative"
        role="alert"
        label="The template could not be loaded"
      >
        {templateResult.error?.message ?? 'The template could not be loaded.'}
      </Callout>
    )

  const template = templateResult.data
  const basePath = `/settings/templates/${encodeURIComponent(template.id)}`
  const startDate = parseDateInput(start ?? '') ?? todaySeconds()

  return (
    <div className="flex flex-col gap-5">
      <DropdownMenu>
        <>
          <RecordDetail.Header
            media={
              <IconTile tone="teal" variant="solid" size="xl">
                <DocumentDuplicateIcon aria-hidden="true" />
              </IconTile>
            }
            title={template.name}
            meta={[template.key]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {
              <>
                <Link
                  href={`${FROM_TEMPLATE_PATH}?templateId=${encodeURIComponent(template.id)}&start=${formatDateInput(startDate)}`}
                  className={buttonVariants()}
                >
                  Use
                </Link>
                <DropdownMenuTrigger
                  aria-label="More actions"
                  title="More actions"
                  className="border-line-strong bg-raised hover:bg-hover focus-visible:outline-info rounded-pill size-control-sm inline-flex cursor-pointer items-center justify-center border focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <MoreHorizontalIcon aria-hidden="true" className="size-4" />
                </DropdownMenuTrigger>
              </>
            }
          </div>
        </>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link href={`${basePath}/edit`} />}>
            Edit
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {versionsResult.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The versions could not be loaded"
        >
          {versionsResult.error.message}
        </Callout>
      ) : null}

      <ProjectsTemplateSummary template={template} />
      <TemplateVersionTable versions={versionsResult.data?.data ?? []} />

      <TemplateStartForm
        basePath={basePath}
        startDate={formatDateInput(startDate)}
      />

      <Suspense fallback={<Skeleton className="h-64" />}>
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
