import Link from 'next/link'
import { z } from 'zod'
import { Suspense } from 'react'
import type { Metadata } from 'next'

import { NewIssueData } from '@/features/projects/components/new-issue-data'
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
    parent?: string | string[]
    project?: string | string[]
    draftId?: string
  }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.create' })
  const query = await searchParams
  const draftId = z.uuid().safeParse(query.draftId)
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
        <Link href="/issues/drafts" className="text-small underline">
          My drafts
        </Link>
      </PageHeader>
      <div className="max-w-3xl">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <NewIssueData
            parentRef={draftId.success ? undefined : parentRef}
            draftId={draftId.success ? draftId.data : undefined}
            projectId={
              Array.isArray(query.project) ? query.project[0] : query.project
            }
          />
        </Suspense>
      </div>
    </Page>
  )
}
