'use client'

import { useEffect, useRef } from 'react'
import type { Issue } from '@876/projects/contracts'

import {
  buildDataTableGroups,
  type BuiltDataTableGroup,
} from '@/components/ui/views/filter-utils'
import { useResourceViewContext } from '@/design-system/views'

import { issueGroupLabel, issueGroupValue } from './issue-groups'
import { useIssuesContext } from './issues-context'

/** The groups of the page's view, or null when it has none. */
export function useIssueGroups(
  issues: readonly Issue[]
): BuiltDataTableGroup<Issue>[] | null {
  const view = useResourceViewContext()
  const { reference } = useIssuesContext()
  const field = view.activeGroupBy
    ? view.resource.fieldsById[view.activeGroupBy]
    : undefined
  if (!field) return null
  return buildDataTableGroups({
    rows: issues,
    field,
    groupCounts: view.groupCounts,
    getValue: (issue) => issueGroupValue(issue, field.id),
    getLabel: (issue) =>
      issueGroupLabel(issue, field.id, reference, view.relationLabels),
  })
}

/** Rows hold only the ID of their cycle and release; asks for the names. */
const NAMED_BY_ID = ['cycle', 'release']

export function useGroupNames(issues: readonly Issue[]) {
  const { activeGroupBy, loadFieldOptions, relationLabels } =
    useResourceViewContext()
  const asked = useRef(new Set<string>())
  useEffect(() => {
    if (!activeGroupBy || !NAMED_BY_ID.includes(activeGroupBy)) return
    const ids = [
      ...new Set(
        issues.flatMap((issue) => issueGroupValue(issue, activeGroupBy) ?? [])
      ),
    ].filter(
      (id) => !relationLabels[activeGroupBy]?.[id] && !asked.current.has(id)
    )
    if (ids.length === 0) return
    ids.forEach((id) => asked.current.add(id))
    void loadFieldOptions?.({ field: activeGroupBy, ids })
  }, [activeGroupBy, issues, loadFieldOptions, relationLabels])
}
