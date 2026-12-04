import {
  NEXT_ISSUE_CHAIN_LIMIT,
  type NextIssueSuggestion,
  type NextIssueSuggestions,
} from '@876/projects/contracts'

import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import {
  listBlockReach,
  type BlockReachRow,
  type NextIssueGraphInput,
} from './suggestions.repository.js'

const PRIORITY_RANK: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

const compare = (a: string, b: string) =>
  a.localeCompare(b, 'en', { numeric: true })

function reasonFor(unblocks: number, chain: readonly string[]): string {
  const rest = unblocks - chain.length
  return `Unblocks ${unblocks} ${unblocks === 1 ? 'Issue' : 'Issues'}: ${chain.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`
}

function byRoot(rows: readonly BlockReachRow[]) {
  const roots = new Map<string, BlockReachRow[]>()
  for (const row of rows) {
    const found = roots.get(row.rootId)
    if (found) found.push(row)
    else roots.set(row.rootId, [row])
  }
  return roots
}

/** Groups of Issues that each block one another, as sorted identifiers. */
function circularDependencies(
  roots: ReadonlyMap<string, readonly BlockReachRow[]>
): string[][] {
  const reaches = (from: string, to: string) =>
    roots.get(from)?.some((row) => row.nodeId === to) ?? false
  const grouped = new Set<string>()
  const cycles: string[][] = []

  for (const [rootId, rows] of roots) {
    if (grouped.has(rootId) || !reaches(rootId, rootId)) continue
    const members = rows.filter((row) => reaches(row.nodeId, rootId))
    for (const member of members) grouped.add(member.nodeId)
    cycles.push(members.map((row) => row.nodeIdentifier).sort(compare))
  }

  return cycles.sort((a, b) => compare(a[0]!, b[0]!))
}

/**
 * Ranks ready Issues by how many open Issues they unblock, then by priority,
 * then by age (D13).
 */
export function rankSuggestions(
  rows: readonly BlockReachRow[],
  limit: number
): Pick<NextIssueSuggestions, 'data' | 'cycles'> {
  const roots = byRoot(rows)
  const ranked: { suggestion: NextIssueSuggestion; createdAt: number }[] = []

  for (const [rootId, found] of roots) {
    const root = found[0]!
    if (!root.candidate) continue
    const unblocked = found
      .filter((row) => row.nodeId !== rootId)
      .sort(
        (a, b) =>
          a.depth - b.depth || compare(a.nodeIdentifier, b.nodeIdentifier)
      )
    if (unblocked.length === 0) continue
    const chain = unblocked
      .slice(0, NEXT_ISSUE_CHAIN_LIMIT)
      .map((row) => row.nodeIdentifier)
    ranked.push({
      createdAt: root.createdAt,
      suggestion: {
        issue: {
          id: rootId,
          identifier: root.identifier,
          title: root.title,
          priority: root.priority,
          projectKey: root.projectKey,
        },
        unblocks: unblocked.length,
        chain,
        reason: reasonFor(unblocked.length, chain),
      },
    })
  }

  ranked.sort(
    (a, b) =>
      b.suggestion.unblocks - a.suggestion.unblocks ||
      (PRIORITY_RANK[b.suggestion.issue.priority] ?? 0) -
        (PRIORITY_RANK[a.suggestion.issue.priority] ?? 0) ||
      a.createdAt - b.createdAt ||
      compare(a.suggestion.issue.identifier, b.suggestion.issue.identifier)
  )

  return {
    data: ranked.slice(0, limit).map((entry) => entry.suggestion),
    cycles: circularDependencies(roots),
  }
}

/** Reads only: a suggestion never assigns, starts, launches or closes work. */
export async function suggestNextIssues(
  organizationId: string,
  input: Omit<NextIssueGraphInput, 'tenantId' | 'now'> & { limit: number }
): Promise<ServiceResult<NextIssueSuggestions>> {
  const { limit, ...graph } = input
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  if (
    graph.scope.type === 'project' &&
    graph.access &&
    !graph.access.projectIds.includes(graph.scope.id)
  )
    return { data: null, error: getError('projects/forbidden') }

  const rows = await listBlockReach({
    ...graph,
    tenantId: tenant.id,
    now: nowUnixSeconds(),
  })

  return {
    data: {
      object: 'projects.next-issue-suggestions',
      ...rankSuggestions(rows, limit),
    },
    error: null,
  }
}
