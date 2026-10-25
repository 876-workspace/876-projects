import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { GlobalActivityData } from '@/features/collaboration/components/activity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Activity' }

export default async function GlobalActivityPage() {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const projectsResult = await projects.projects.list(orgId, { limit: 20 })

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/" className="hover:text-fg">
          Home
        </Link>
      </p>
      <ProjectsPageHeader title="Activity" />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <GlobalActivityData
          orgId={orgId}
          projects={(projectsResult.data?.data ?? []).map((project) => ({
            id: project.id,
            key: project.key,
          }))}
        />
      </Suspense>
    </div>
  )
}
