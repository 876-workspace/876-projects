import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { EditBudgetData } from '@/features/finance/components/edit-budget-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Edit budget' }

type Props = { params: Promise<{ projectId: string; budgetId: string }> }

export default async function EditBudgetPage({ params }: Props) {
  await requireAppAccess({
    module: 'project-finance',
    permission: 'projects.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, budgetId } = await params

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
        title="Edit budget"
      />
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <EditBudgetData
          orgId={orgId}
          projectId={projectId}
          budgetId={budgetId}
        />
      </Suspense>
    </div>
  )
}
