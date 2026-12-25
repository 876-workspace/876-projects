'use client'

import { useCallback } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { Issue } from '@876/projects/contracts'
import type { IssueListScope } from '@876/projects/list-views'

import { Section, SectionHeader } from '@/components/patterns/section'
import type { ResourceViewsBootstrap } from '@/lib/views/load-resource-views'
import type { ServedRows } from '@/lib/views/view-list-request'

import { issueListPath } from './issue-links'
import { IssuesViewScope } from './issues-context'
import { IssuesOfRecord } from './issues-section'
import type { IssueListReference } from './load-issue-reference'
import type { IssuePage } from './load-issue-rows'

/** What `loadRecordIssues` reads on the server for one record's section. */
export type RecordIssues = {
  scope: IssueListScope
  views: ResourceViewsBootstrap
  reference: IssueListReference
  served: ServedRows<IssuePage>
}

type RecordIssuesProps = {
  issues: RecordIssues
  title: string
  /** The heading's ID, for links to the section. */
  id?: string
  empty: string
  rowActions?: (issue: Issue) => { label: string; onSelect: () => void }[]
}

/** The Issues of a cycle, goal or label, on that record's own page. */
export function RecordIssuesSection({
  issues: { served, ...list },
  title,
  id,
  empty,
  rowActions,
}: RecordIssuesProps) {
  return (
    <Section aria-label={title}>
      <SectionHeader id={id} title={title} />
      <IssuesViewScope
        kind="section"
        basePath={issueListPath(list.scope)}
        rowActions={rowActions}
        {...list}
      >
        <IssuesOfRecord served={served} empty={{ title: empty }} />
      </IssuesViewScope>
    </Section>
  )
}

/** A goal's Issues, each with a preview beside the goal (`?issue=`). */
export function GoalIssuesSection(
  props: Omit<RecordIssuesProps, 'rowActions'>
) {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const rowActions = useCallback(
    (issue: Issue) => [
      {
        label: 'Preview',
        onSelect: () => {
          const params = new URLSearchParams(search)
          params.set('issue', issue.identifier)
          router.push(`${pathname}?${params}`, { scroll: false })
        },
      },
    ],
    [pathname, router, search]
  )
  return <RecordIssuesSection {...props} rowActions={rowActions} />
}
