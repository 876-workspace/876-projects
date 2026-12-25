import type { Metadata } from 'next'

import {
  loadIssueList,
  newIssueActions,
  serveIssueRows,
} from '@/features/projects/issues/issue-list-data'
import { IssuesViewScope } from '@/features/projects/issues/issues-context'
import {
  IssuesPage,
  IssuesSection,
} from '@/features/projects/issues/issues-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Board' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** The Issues list, opened as a board. It has the same views and filters. */
export default async function BoardPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const [list, served] = await Promise.all([
    loadIssueList('board'),
    serveIssueRows({ kind: 'board', searchParams: await searchParams }),
  ])
  return (
    <IssuesViewScope kind="board" basePath="/board" {...list}>
      <IssuesPage>
        <IssuesSection
          label="Board"
          manageHref="/issues/views"
          served={served}
          {...newIssueActions(access)}
        />
      </IssuesPage>
    </IssuesViewScope>
  )
}
