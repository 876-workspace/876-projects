import {
  DEFAULT_ISSUE_DISPLAY,
  ISSUE_DISPLAY_GROUPS,
  ISSUE_ORDERS,
  ISSUE_PRIORITIES,
  createIssueDisplayState,
  decodeIssueDisplayParam,
  decodeIssueFilterParam,
  type IssueDisplayState,
  type IssueOrder,
  type IssuePriority,
} from '@876/projects/contracts'

import type {
  IssueGroupBy,
  IssueSearchParams,
  ParsedIssueFilters,
} from '@/types/issues'

const GROUPS: readonly IssueGroupBy[] = ISSUE_DISPLAY_GROUPS

function trimmed(value?: string): string | undefined {
  const result = value?.trim()
  return result ? result : undefined
}

function isPriority(value?: string): value is IssuePriority {
  return Boolean(
    value &&
    ISSUE_PRIORITIES.includes(value as (typeof ISSUE_PRIORITIES)[number])
  )
}

function isOrder(value?: string): value is IssueOrder {
  return Boolean(value && ISSUE_ORDERS.includes(value as IssueOrder))
}

function isGroup(value?: string): value is IssueGroupBy {
  return Boolean(value && GROUPS.includes(value as IssueGroupBy))
}

function isWorkflowStateKey(value?: string): value is string {
  return Boolean(value && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value))
}

/**
 * Small filters stay readable. A builder filter travels as one base64url `f`
 * parameter; every decoder failure is treated as "no AST filter", so a broken
 * or hand-edited link never crashes the page.
 */
export function parseIssueFilters(
  params: IssueSearchParams,
  defaultGroup: IssueGroupBy = 'none',
  baseDisplay?: Partial<IssueDisplayState>
): ParsedIssueFilters {
  const github = ['linked', 'not-linked', 'open', 'closed'].includes(
    params.github ?? ''
  )
    ? params.github
    : undefined
  const q = trimmed(params.q)
  const project = trimmed(params.project)
  const assignee = trimmed(params.assignee)
  const label = trimmed(params.label)
  const status = trimmed(params.status)
  const priority = trimmed(params.priority)
  const orderParam = trimmed(params.order)
  const groupParam = trimmed(params.group)
  const fParam = trimmed(params.f)
  const dParam = trimmed(params.d)
  const filter = fParam
    ? (decodeIssueFilterParam(fParam) ?? undefined)
    : undefined
  const storedDisplay = dParam
    ? (decodeIssueDisplayParam(dParam) ?? null)
    : null
  const effectiveDisplay = storedDisplay ?? baseDisplay
  const groupBy = isGroup(groupParam)
    ? groupParam
    : (effectiveDisplay?.group ?? defaultGroup)
  const order = isOrder(orderParam)
    ? orderParam
    : effectiveDisplay?.order
  const display: IssueDisplayState = createIssueDisplayState({
    ...(effectiveDisplay ?? {}),
    group: groupBy,
    order: order ?? DEFAULT_ISSUE_DISPLAY.order,
  })

  return {
    query: {
      q,
      github,
      project,
      assignee,
      label,
      status: isWorkflowStateKey(status) ? status : undefined,
      priority: isPriority(priority) ? priority : undefined,
      order,
      includeArchived: params.archived === 'true',
      startingAfter: trimmed(params.cursor),
      limit: 25,
      ...(filter ? { filter } : {}),
    },
    values: {
      ...(params.view ? { view: params.view } : {}),
      ...(params.archived ? { archived: params.archived } : {}),
      q,
      github,
      project,
      assignee,
      label,
      status: isWorkflowStateKey(status) ? status : undefined,
      priority: isPriority(priority) ? priority : undefined,
      order,
      group: groupBy,
      ...(filter ? { f: params.f } : {}),
      ...(storedDisplay ? { d: params.d } : {}),
    },
    groupBy,
    filter,
    display,
  }
}
