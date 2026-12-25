import type { Metadata } from 'next'

import {
  newIssueActions,
  serveIssueRows,
} from '@/features/projects/issues/issue-list-data'
import {
  IssuesPage,
  IssuesSection,
} from '@/features/projects/issues/issues-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Issues' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function IssuesListPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const served = await serveIssueRows({
    kind: 'issues',
    searchParams: await searchParams,
  })
  return (
    <IssuesPage>
      <IssuesSection
        manageHref="/issues/views"
        served={served}
        {...newIssueActions(access)}
      />
    </IssuesPage>
  )
}
