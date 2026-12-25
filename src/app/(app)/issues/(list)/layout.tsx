import type { ReactNode } from 'react'

import { loadIssueList } from '@/features/projects/issues/issue-list-data'
import { IssuesViewScope } from '@/features/projects/issues/issues-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

/** The Issues list and its views page share one set of views. */
export default async function IssuesLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.view' })
  return (
    <IssuesViewScope basePath="/issues" {...await loadIssueList('issues')}>
      {children}
    </IssuesViewScope>
  )
}
