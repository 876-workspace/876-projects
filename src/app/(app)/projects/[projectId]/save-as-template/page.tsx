import Link from 'next/link'
import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { SaveAsTemplateData } from '@/features/templates/components/save-as-template-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Save as template')
}

type Props = { params: Promise<{ projectId: string }> }

export default async function SaveAsTemplatePage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}`}
          className="hover:text-fg"
        >
          Project
        </Link>
      </p>
      <ProjectsPageHeader title="Save as template" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <SaveAsTemplateData
          orgId={orgId}
          projectId={decodeURIComponent(projectId)}
        />
      </Suspense>
    </div>
  )
}
