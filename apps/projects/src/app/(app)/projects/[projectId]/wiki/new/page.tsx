import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { WikiNewPageData } from '@/features/collaboration/components/wiki-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../../_components/project-tabs'

export const metadata: Metadata = { title: 'New wiki page' }

type Props = { params: Promise<{ projectId: string }> }

export default async function WikiNewPage({ params }: Props) {
  await requireAppAccess({
    module: 'documentation',
    permission: 'projects.edit',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/wiki`}
          className="hover:text-fg"
        >
          Wiki
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">New wiki page</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <WikiNewPageData orgId={orgId} userId={userId} projectId={projectId} />
      </Suspense>
    </div>
  )
}
