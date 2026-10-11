import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { DiscussionThreadData } from '@/features/collaboration/components/discussion-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../../_components/project-tabs'

export const metadata: Metadata = { title: 'Discussion' }

type Props = { params: Promise<{ projectId: string; discussionId: string }> }

export default async function DiscussionThreadPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, discussionId } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/discussions`}
          className="hover:text-fg"
        >
          Discussions
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DiscussionThreadData
          orgId={orgId}
          projectId={projectId}
          discussionId={discussionId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
