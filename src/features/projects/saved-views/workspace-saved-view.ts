import {
  createIssueFilter,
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
  if (!savedFilter.success || (hasOverlayParam && !overlay))
    return { ok: false }
  if (!overlay?.root.children.length)
    return { ok: true, filter: savedFilter.data }
  if (!savedFilter.data.root.children.length)
    return { ok: true, filter: overlay }
  const { root } = savedFilter.data
  const children = (group: IssueFilter['root']) =>
    group.op === 'and' ? group.children : [group]
  const combined = issueFilterSchema.safeParse(
    createIssueFilter([...children(root), ...children(overlay.root)])
  )
  return combined.success ? { ok: true, filter: combined.data } : { ok: false }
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

/** Store the effective list, not just its filter-bar overlay. */
export function workspaceIssueViewSnapshot(input: {
  filter?: IssueFilter
  malformed?: boolean
  statusIds?: string[]
  display: IssueDisplayState
  project?: string
  assignee?: string
  creator?: string
  label?: string
  priority?: string
  q?: string
  github?: string
  includeArchived?: boolean
}): { filters: IssueFilter; display: SavedView['display'] } | null {
  // These query modes cannot be represented by the stored Issue filter.
  if (
    input.malformed ||
    input.q ||
    input.includeArchived ||
    input.github ||
    input.statusIds?.length === 0
  )
    return null
  const conditions = legacyParamsToFilter({
    project: input.project,
    assignee: input.assignee,
    creator: input.creator,
    label: input.label,
    priority: input.priority,
    status: input.statusIds?.join(','),
  }).root.children
  const combined = resolveWorkspaceSavedFilter(
    input.filter ?? createIssueFilter(),
    createIssueFilter(conditions),
    true
  )
  return combined.ok
    ? {
        filters: combined.filter,
        display: {
          layout: 'list',
          groupBy: input.display.group,
          orderBy: input.display.order,
          properties: input.display.properties,
        },
      }
    : null
}
