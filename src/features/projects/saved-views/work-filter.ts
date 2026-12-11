import {
  createIssueFilter,
  issueFilterSchema,
  type IssueFilter,
  type IssueFilterGroup,
  type IssuePriority,
  type SavedView,
} from '@876/projects/contracts'

import type { ViewHeadingSection } from '@/design-system/data/view-heading'

export const PROJECT_ISSUE_SYSTEM_VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'My work' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'agent-active', label: 'Agent active' },
  { id: 'needs-verification', label: 'Needs verification' },
] as const

export function buildProjectIssuesHref(
  projectId: string,
  viewId: string,
  options?: { status?: string; teamId?: string; priority?: string }
): string {
  const basePath = `/projects/${encodeURIComponent(projectId)}/issues`
  const params = new URLSearchParams()
  if (viewId && viewId !== 'all') params.set('view', viewId)
  if (options?.status) params.set('status', options.status)
  if (options?.teamId) params.set('team', options.teamId)
  if (options?.priority) params.set('priority', options.priority)
  const qs = params.toString()
  return `${basePath}${qs ? `?${qs}` : ''}`
}

export function buildProjectIssueViewSections(
  projectId: string,
  savedViews: readonly SavedView[],
  options?: { teamId?: string; priority?: string }
): ViewHeadingSection[] {
  const linkOptions = {
    teamId: options?.teamId,
    priority: options?.priority,
  }
  return [
    {
      label: 'DEFAULT VIEWS',
      views: PROJECT_ISSUE_SYSTEM_VIEWS.map((tab) => ({
        value: tab.id,
        label: tab.label,
        href: buildProjectIssuesHref(projectId, tab.id, linkOptions),
      })),
    },
    ...(savedViews.length > 0
      ? [
          {
            label: 'SAVED VIEWS',
            views: savedViews.map((view) => ({
              value: view.id,
              label: view.name,
              href: buildProjectIssuesHref(projectId, view.id, linkOptions),
            })),
          },
        ]
      : []),
  ]
}

/**
 * Builds the filter a Work-tab "Save view" stores. Returns null rather than
 * changing the requested conditions when the result is not a valid
 * `IssueFilter` (`v: 1` with `kind` nodes). Scalar page state that the list
 * query carries outside the filter (My work's `assignee`, the Team chip's
 * `team`, optional `priority`) is serialized as conditions so the saved view
 * reproduces the page.
 */
export function buildSaveableIssueFilter(input: {
  filter?: unknown
  assignee?: string
  team?: string
  priority?: IssuePriority
}): IssueFilter | null {
  const children: IssueFilterGroup['children'] = []
  const parsed = issueFilterSchema.safeParse(input.filter)
  if (input.filter !== undefined && !parsed.success) return null
  if (parsed.success) {
    const { root } = parsed.data
    if (root.op === 'and') children.push(...root.children)
    else if (root.children.length > 0) children.push(root)
  }
  if (input.assignee)
    children.push({
      kind: 'condition',
      field: 'assignee',
      operator: 'is',
      value: input.assignee,
    })
  if (input.team)
    children.push({
      kind: 'condition',
      field: 'team',
      operator: 'is',
      value: input.team,
    })
  if (input.priority)
    children.push({
      kind: 'condition',
      field: 'priority',
      operator: 'is',
      value: input.priority,
    })
  const result = issueFilterSchema.safeParse(createIssueFilter(children))
  return result.success ? result.data : null
}
