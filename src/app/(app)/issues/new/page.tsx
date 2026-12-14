import { Suspense } from 'react'
import type { Metadata } from 'next'

import { NewIssueData } from '@/features/projects/components/new-issue-data'
import { readIssueCreationLink } from '@/features/projects/components/issue-creation-link'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New issue' }

export default async function NewIssuePage({
  searchParams,
}: {
  searchParams: Promise<{
    [key: string]: string | string[] | undefined
  }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.create' })
  const query = await searchParams
  const creation = readIssueCreationLink(query)
  const parentRef = Array.isArray(query.parent) ? query.parent[0] : query.parent

  return (
    <Page>
      <PageBack href="/issues" label="Issues" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Issues
        </p>
        <PageTitle>New issue</PageTitle>
        <PageDescription>
          Describe the work, then assign it to someone.
        </PageDescription>
      </PageHeader>
      <div className="max-w-3xl">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <NewIssueData
            parentRef={creation ? undefined : parentRef}
            creation={creation}
            projectId={
              creation
                ? undefined
                : Array.isArray(query.project)
                  ? query.project[0]
                  : query.project
            }
          />
        </Suspense>
      </div>
    </Page>
  )
}
