import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditTemplateData } from '@/features/templates/components/edit-template-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Edit template' }

type Props = { params: Promise<{ templateId: string }> }

export default async function EditTemplatePage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { templateId } = await params
  const templateHref = `/settings/templates/${encodeURIComponent(templateId)}`

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href={templateHref} label="Template" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href={templateHref} className="hover:text-fg">
          Template
        </Link>
      </p>
      <PageHeader>
        <PageTitle>Edit template</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <EditTemplateData
          orgId={orgId}
          templateId={decodeURIComponent(templateId)}
        />
      </Suspense>
    </div>
  )
}
