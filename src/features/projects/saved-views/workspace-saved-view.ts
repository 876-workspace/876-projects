import {
  createIssueDisplayState,
  createIssueFilter,
  encodeIssueFilterParam,
  ISSUE_DISPLAY_GROUPS,
  ISSUE_DISPLAY_PROPERTIES,
  ISSUE_ORDERS,
  issueFilterSchema,
  legacyParamsToFilter,
  type IssueDisplayState,
  type IssueFilter,
  type SavedView,
} from '@876/projects/contracts'

export function resolveWorkspaceSavedFilter(
  saved: unknown,
  overlay: IssueFilter | undefined,
  hasOverlayParam: boolean
): { ok: true; filter: IssueFilter } | { ok: false } {
  const savedFilter = issueFilterSchema.safeParse(saved)
  if (!savedFilter.success) return { ok: false }
  if (!hasOverlayParam) return { ok: true, filter: savedFilter.data }
  const draft = issueFilterSchema.safeParse(overlay)
  // An explicit draft replaces the saved filter, including an empty tree.
  return draft.success ? { ok: true, filter: draft.data } : { ok: false }
}

export function writeWorkspaceFilter(
  params: URLSearchParams,
  filter: IssueFilter | null,
  savedId?: string
) {
  if (savedId) params.set('view', savedId)
  if (filter || savedId)
    params.set('f', encodeIssueFilterParam(filter ?? createIssueFilter([])))
  else params.delete('f')
  params.delete('cursor')
  params.delete('after')
  params.delete('before')
  return params
}

export function savedWorkspaceDisplay(
  display: SavedView['display'] | undefined
): Partial<IssueDisplayState> {
  const group = ISSUE_DISPLAY_GROUPS.find((value) => value === display?.groupBy)
  const order = ISSUE_ORDERS.find((value) => value === display?.orderBy)
  const properties = display?.properties?.flatMap((value) => {
    const property = ISSUE_DISPLAY_PROPERTIES.find((entry) => entry === value)
    return property ? [property] : []
  })
  return {
    ...(group ? { group } : {}),
    ...(order ? { order } : {}),
    ...(properties?.length ? { properties: [...new Set(properties)] } : {}),
  }
}

/**
 * Captures the effective workspace list state. Unsupported flat controls
 * return null instead of silently saving a broader view.
 */
export function workspaceIssueViewSnapshot({
  filter,
  malformed,
  statusIds,
  display,
  query,
}: {
  filter?: IssueFilter
  malformed?: boolean
  statusIds?: string[]
  display?: Partial<IssueDisplayState>
  query?: {
    q?: string
    github?: 'linked' | 'not-linked' | 'open' | 'closed'
    project?: string
    assignee?: string
    creator?: string
    label?: string | string[]
    priority?: string | string[]
    includeArchived?: boolean
  }
}): { filters: IssueFilter; display: SavedView['display'] } | null {
  if (
    malformed ||
    query?.q ||
    query?.github ||
    query?.includeArchived ||
    statusIds?.length === 0
  )
    return null

  const legacyFilter = legacyParamsToFilter({
    project: query?.project,
    assignee: query?.assignee,
    creator: query?.creator,
    label: query?.label,
    priority: query?.priority,
    status: statusIds?.join(','),
  })
  const combined = resolveWorkspaceSavedFilter(
    filter ?? createIssueFilter(),
    legacyFilter,
    true
  )
  if (!combined.ok) return null

  const normalizedDisplay = createIssueDisplayState(display)
  return {
    filters: combined.filter,
    display: {
      layout: 'list',
      groupBy: normalizedDisplay.group,
      orderBy: normalizedDisplay.order,
      properties: normalizedDisplay.properties,
    },
  }
}
