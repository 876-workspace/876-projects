import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { WikiEditPageData } from '@/features/collaboration/components/wiki-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../../../_components/project-tabs'

export const metadata: Metadata = { title: 'Edit wiki page' }

type Props = { params: Promise<{ projectId: string; pageRef: string }> }

export default async function WikiEditPage({ params }: Props) {
  await requireAppAccess({
    module: 'documentation',
    permission: 'projects.edit',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, pageRef } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(pageRef)}`}
          className="hover:text-fg"
        >
          Wiki page
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Edit wiki page</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <WikiEditPageData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          pageRef={pageRef}
        />
      </Suspense>
    </div>
  )
}
