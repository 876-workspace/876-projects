import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ProjectActivityData } from '@/features/collaboration/components/activity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata: Metadata = { title: 'Activity' }

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ cursor?: string }>
}

export default async function ProjectActivityPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { cursor } = await searchParams

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Activity</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectActivityData
          orgId={orgId}
          projectId={projectId}
          cursor={cursor}
        />
      </Suspense>
    </div>
  )
}
