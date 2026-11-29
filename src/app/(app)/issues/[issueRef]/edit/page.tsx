import type { Metadata } from 'next'
import { issueMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditIssueData } from '@/features/projects/components/edit-issue-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ issueRef: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ issueRef: string }>
}): Promise<Metadata> {
  return issueMetadata(params, 'Edit')
}

export default async function EditIssuePage({ params }: Props) {
  await requireAppAccess({ module: 'issues', permission: 'issues.edit' })
  const { issueRef } = await params
  const decodedIssueRef = decodeURIComponent(issueRef)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={`Issues / ${decodedIssueRef.toUpperCase()}`}
        title={`Edit ${decodedIssueRef.toUpperCase()}`}
      />
      <div className="mt-5 max-w-3xl">
        <Suspense
          fallback={
            <div className="space-y-4" aria-label="Loading issue editor">
              <ProjectsSkeleton className="h-8 w-full" />
              <ProjectsSkeleton className="h-32 w-full" />
              <ProjectsSkeleton className="h-8 w-full" />
              <ProjectsSkeleton className="h-8 w-full" />
            </div>
          }
        >
          <EditIssueData issueRef={decodedIssueRef} />
        </Suspense>
      </div>
    </div>
  )
}
