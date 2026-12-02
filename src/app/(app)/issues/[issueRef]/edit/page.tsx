import type { Metadata } from 'next'
import { issueMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditIssueData } from '@/features/projects/components/edit-issue-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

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
    <Page>
      <PageBack
        href={`/issues/${encodeURIComponent(decodedIssueRef)}`}
        label={decodedIssueRef.toUpperCase()}
      />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          {`Issues / ${decodedIssueRef.toUpperCase()}`}
        </p>
        <PageTitle>{`Edit ${decodedIssueRef.toUpperCase()}`}</PageTitle>
      </PageHeader>
      <div className="max-w-3xl">
        <Suspense
          fallback={
            <div className="space-y-4" aria-label="Loading issue editor">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          }
        >
          <EditIssueData issueRef={decodedIssueRef} />
        </Suspense>
      </div>
    </Page>
  )
}
