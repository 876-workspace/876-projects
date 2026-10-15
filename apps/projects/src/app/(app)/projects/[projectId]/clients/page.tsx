import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ProjectClientsData } from '@/features/collaboration/components/clients-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata: Metadata = { title: 'Clients' }

type Props = { params: Promise<{ projectId: string }> }

export default async function ProjectClientsPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'client-portal',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Clients</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectClientsData
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
