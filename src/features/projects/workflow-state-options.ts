import 'server-only'

import type { ClientError, WorkflowState } from '@876/projects/contracts'
import { cache } from 'react'

import { projects } from '@/lib/clients/projects'

export type WorkflowStateOptionsResult = {
  /** Union of visible states, one per key (first occurrence wins). */
  states: WorkflowState[]
  /** Every visible state, including same-key states owned by different Teams. */
  scopedStates: WorkflowState[]
  error: ClientError | null
}

/**
 * Request-memoized workflow-state fetch for the Issues/Board filter chrome.
 * `React.cache` compares arguments with `Object.is`, so this must take the
 * primitive `orgId` — never an object literal. The Issues/Board pages and
 * their data components all call this with the same `orgId` and share one
 * round trip per request.
 */
export const loadWorkflowStateOptions = cache(
  async (orgId: string): Promise<WorkflowStateOptionsResult> => {
    const result = await projects.workflowStates.list(orgId, {
      scope: 'visible',
    })
    const scopedStates = result.data?.data ?? []
    return {
      states: dedupeStatesByKey(scopedStates),
      scopedStates,
      error: result.error ?? null,
    }
  }
)

export function dedupeStatesByKey<T extends Pick<WorkflowState, 'key'>>(
  states: readonly T[]
): T[] {
  const seen = new Set<string>()
  return states.filter((state) => {
    if (seen.has(state.key)) return false
    seen.add(state.key)
    return true
  })
}

export type IssueStatusOption = { value: string; label: string }

type OptionState = Pick<WorkflowState, 'key' | 'name'> & {
  team?: { id: string; name: string } | null
}

/**
 * Heading options for `StatusFilterHeading`: `all` first, then one per state
 * key. The filter value is the key, so states sharing a key collapse into one
 * option; when their names differ they are listed grouped by Team, e.g.
 * `In review (Platform) / Review (Design)`.
 */
export function buildIssueStatusOptions(
  states: readonly OptionState[]
): IssueStatusOption[] {
  const byKey = new Map<string, OptionState[]>()
  for (const state of states) {
    byKey.set(state.key, [...(byKey.get(state.key) ?? []), state])
  }
  const options = [...byKey.entries()].map(([key, group]) => {
    const names = new Set(group.map((state) => state.name))
    if (names.size === 1) return { value: key, label: group[0]!.name }
    const byTeam = new Map<string, string>()
    for (const state of group) {
      const team = state.team?.name ?? 'Workspace'
      byTeam.set(team, `${state.name} (${team})`)
    }
    return { value: key, label: [...byTeam.values()].join(' / ') }
  })
  return [
    { value: 'all', label: 'All states' },
    { value: 'active', label: 'Active' },
    ...options,
  ]
}

export type ResolvedIssueStatus = {
  /** Value for `StatusFilterHeading` — always a known option. */
  headingValue: string
  /** Status to send to the issues query — `undefined` means unfiltered. */
  queryStatus: string | string[] | undefined
}

function isActiveState(
  state: Pick<WorkflowState, 'category' | 'archivedAt'>
): boolean {
  if (state.archivedAt) return false
  const category = state.category
  return category !== 'completed' && category !== 'canceled'
}

/**
 * Resolves the raw `status` URL value against the org's workflow states.
 */
export function resolveIssueStatus(
  rawStatus: string | undefined,
  states: readonly Pick<WorkflowState, 'key' | 'category' | 'archivedAt'>[]
): ResolvedIssueStatus {
  const headingValue =
    rawStatus &&
    (rawStatus === 'all' || states.some((state) => state.key === rawStatus))
      ? rawStatus
      : 'active'
  if (headingValue === 'all') {
    return {
      headingValue: 'all',
      queryStatus: undefined,
    }
  }
  return {
    headingValue,
    queryStatus:
      headingValue === 'active'
        ? states.filter(isActiveState).map((state) => state.key)
        : headingValue,
  }
}
