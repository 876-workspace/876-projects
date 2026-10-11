import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ProjectDiscussionsData } from '@/features/collaboration/components/discussion-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata: Metadata = { title: 'Discussions' }

type Props = { params: Promise<{ projectId: string }> }

export default async function ProjectDiscussionsPage({ params }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page flex flex-col gap-5">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Discussions</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectDiscussionsData orgId={orgId} projectId={projectId} />
      </Suspense>
    </div>
  )
}
