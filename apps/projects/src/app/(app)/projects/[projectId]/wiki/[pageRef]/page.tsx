import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { WikiPageData } from '@/features/collaboration/components/wiki-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../../_components/project-tabs'

type Props = { params: Promise<{ projectId: string; pageRef: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pageRef } = await params
  return { title: decodeURIComponent(pageRef) }
}

export default async function WikiPageRoute({ params }: Props) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, pageRef } = await params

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
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <WikiPageData
          orgId={orgId}
          projectId={projectId}
          pageRef={pageRef}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
