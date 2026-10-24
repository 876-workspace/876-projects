import { Suspense } from 'react'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import type { Metadata } from 'next'

import { NewIssueData } from '@/features/projects/components/new-issue-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata: Metadata = { title: 'New issue' }

export default async function NewIssuePage({
  searchParams,
}: {
  searchParams: Promise<{
    parent?: string | string[]
    project?: string | string[]
  }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.create' })
  const query = await searchParams
  const parentRef = Array.isArray(query.parent) ? query.parent[0] : query.parent

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow="Issues"
        title="New issue"
        description="Describe the work, then assign it to someone."
      />
      <div className="mt-5 max-w-3xl">
        <Suspense fallback={<ProjectsSkeleton className="h-96 w-full" />}>
          <NewIssueData
            parentRef={parentRef}
            projectId={
              Array.isArray(query.project) ? query.project[0] : query.project
            }
          />
        </Suspense>
      </div>
    </div>
  )
}
