import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { NewBudgetData } from '@/features/finance/components/new-budget-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New budget' }

type Props = { params: Promise<{ projectId: string }> }

export default async function NewBudgetPage({ params }: Props) {
  await requireAppAccess({ module: 'project-finance', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/finance`}
            className="hover:text-fg"
          >
            Finance
          </Link>
        }
        title="New budget"
      />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <NewBudgetData orgId={orgId} projectId={projectId} />
      </Suspense>
    </div>
  )
}
