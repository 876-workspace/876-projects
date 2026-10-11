import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { GanttData } from '@/features/projects/components/gantt-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata: Metadata = { title: 'Gantt' }

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ baselineId?: string }>
}

export default async function ProjectGanttPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { baselineId } = await searchParams

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title="Gantt"
        description="Advisory schedule — dragging updates that work item's planned dates only."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-80 w-full" />}>
        <GanttData
          orgId={orgId}
          projectId={projectId}
          baselineId={baselineId}
        />
      </Suspense>
    </div>
  )
}
