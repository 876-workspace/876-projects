import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditTemplateData } from '@/features/templates/components/edit-template-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Edit template' }

type Props = { params: Promise<{ templateId: string }> }

export default async function EditTemplatePage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { templateId } = await params

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link
          href={`/settings/templates/${encodeURIComponent(templateId)}`}
          className="hover:text-fg"
        >
          Template
        </Link>
      </p>
      <ProjectsPageHeader title="Edit template" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditTemplateData
          orgId={orgId}
          templateId={decodeURIComponent(templateId)}
        />
      </Suspense>
    </div>
  )
}
