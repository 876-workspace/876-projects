import {
  FAILED_EXECUTION_STATUSES,
  type CleanupReceiptStep,
} from '@876/projects'
import { advanceForDeliverySafely, resolveIssue } from '../issues/index.js'
import { closeRunsForIssuesSafely } from './delivery.run-auto-close.js'
import * as repository from './delivery.run-closeout.repository.js'
import { cascadeGoalStatusForIssueSafely } from './delivery.status-cascade.js'

const FENCE_PATTERN = /^\s*(?:[-*+]\s+)?(`{3,}(?=[^`]*$)|~{3,})(.*)$/
const ISSUE_KEY_PATTERN = /^([A-Z][A-Z0-9]{1,15})-(\d+)\b/
const ISSUE_RANGE_PATTERN =
  /^([A-Z][A-Z0-9]{1,15})-(\d+)\s+(?:to|through|-|–)\s+([A-Z][A-Z0-9]{1,15})-(\d+)\b/
const MAX_ISSUE_RANGE_KEYS = 200n

/** Drops fenced code and block quotes, including lazy quote continuations. */
function stripBlocks(text: string): string {
  let fence: string | null = null
  let quoted = false
  return text
    .split(/\r?\n/)
    .map((line) => {
      const marker = FENCE_PATTERN.exec(line)
      if (fence !== null) {
        if (marker?.[1]?.startsWith(fence) && marker[2]?.trim() === '')
          fence = null
        return ''
      }
      if (marker) {
        fence = marker[1] ?? null
        quoted = false
        return ''
      }
      if (/^\s*(?:[-*+]\s+)?>/.test(line)) quoted = true
      else if (line.trim() === '' || /^\s*(?:#|[-*+]\s)/.test(line))
        quoted = false
      return quoted ? '' : line
    })
    .join('\n')
}

// Only the PR policy declaration authorizes closure. A phase key in prose
// carries no delivery signal, even when it also appears in the title.
export function classifyIssueKeys(body: string | null | undefined) {
  const declaration = stripBlocks(body ?? '')
    .split('\n')
    .map((line) => line.replace(/[*_`]/g, '').trim())
    .find((line) => /^issues?:/i.test(line))
  const list = declaration?.replace(/^issues?:/i, '').trim() ?? ''
  if (/^none\b/i.test(list)) return []
  const keys = []
  for (const entry of list.split(',')) {
    const part = entry.trim()
    const key = part.match(ISSUE_KEY_PATTERN)?.[0]
    if (!key) break
    const range = part.match(ISSUE_RANGE_PATTERN)
    if (range) {
      const [, prefix, fromNumber, endPrefix, toNumber] = range
      if (prefix === endPrefix) {
        const start = BigInt(fromNumber)
        const end = BigInt(toNumber)
        const count = end - start + 1n
        if (count > 1n && count <= MAX_ISSUE_RANGE_KEYS) {
          for (let number = start; number <= end; number += 1n)
            keys.push(`${prefix}-${number}`)
          continue
        }
      }
    }
    keys.push(key)
  }
  return [...new Set(keys)]
}

type CloseTarget = { label: string; goalId: string | null }

export type CloseDeliveredIssuesParams = {
  organizationId: string
  tenantId: string
  runId: string
  prBody?: string | null
  /** Who confirmed the merge, recorded in the step detail. */
  mergeSource: string
  dryRun: boolean
}

async function resolveDeliveredIssues(params: CloseDeliveredIssuesParams) {
  const targets = new Map<string, CloseTarget>()
  const unresolved: string[] = []
  const reasons: string[] = []
  for (const key of classifyIssueKeys(params.prBody)) {
    const issue = await resolveIssue(params.tenantId, key)
    if (!issue || issue.deletedAt !== null) {
      unresolved.push(key)
      continue
    }
    if (issue.completedAt != null || issue.canceledAt != null) {
      if (params.dryRun)
        reasons.push(
          `${key} already closed (${issue.canceledAt != null ? 'cancelled' : 'Done'}).`
        )
    } else {
      const worker = await repository.lastWorkerResult(
        params.tenantId,
        issue.id
      )
      if (worker?.status === 'queued' || worker?.status === 'running') {
        reasons.push(`${key} stays open: work on it is still running.`)
        continue
      }
      if (worker && worker.status !== 'completed') {
        const outcome = FAILED_EXECUTION_STATUSES.some(
          (status) => status === worker.status
        )
          ? 'failed'
          : 'was cancelled'
        reasons.push(`${key} stays open: its last work ${outcome}.`)
        continue
      }
      if (params.dryRun)
        reasons.push(
          `${key} would close: ${worker ? 'its last work completed' : 'the merged pull request lists it and it has no worker execution'}.`
        )
    }
    targets.set(issue.id, {
      label: issue.identifier,
      goalId: issue.goalId ?? null,
    })
  }
  return { targets, unresolved, reasons }
}

function listed(labels: readonly string[]): string {
  return labels.length > 0 ? labels.join(', ') : 'none'
}

/**
 * Moves every delivered Issue to Done (forward only, Canceled untouched) and
 * completes each Goal that has no open Issue left. Returns the `issues` and
 * `goals` finalize steps.
 */
export async function closeDeliveredIssues(
  params: CloseDeliveredIssuesParams
): Promise<CleanupReceiptStep[]> {
  const { targets, unresolved, reasons } = await resolveDeliveredIssues(params)
  const entries = [...targets]
  const merged = `Merge confirmed by ${params.mergeSource}.`

  if (params.dryRun) {
    return [
      {
        name: 'issues',
        status: 'skipped',
        detail: `${merged} Dry run: ${[...reasons, ...unresolved.map((key) => `${key} not found.`)].join(' ') || 'No Issues listed.'}`,
      },
      {
        name: 'goals',
        status: 'skipped',
        detail: 'Dry run: no Goal evaluated.',
      },
    ]
  }

  const results = await advanceForDeliverySafely(
    params.organizationId,
    entries.map(([issueId]) => issueId),
    'done',
    { type: 'system', id: 'run-finalize' }
  )
  // The Run being finalized is completed by finalize itself, after this.
  await closeRunsForIssuesSafely(
    params.organizationId,
    entries.flatMap(([issueId], index) =>
      results[index]?.moved ? [issueId] : []
    ),
    [params.runId]
  )
  const moved: string[] = []
  const alreadyClosed: string[] = []
  const failed: string[] = []
  // One Issue per Goal is enough to re-evaluate it.
  const goalIssues = new Map<string, { issueId: string; goalId: string }>()
  entries.forEach(([issueId, target], index) => {
    const result = results[index]
    if (result?.moved) moved.push(target.label)
    else if (result?.reason === 'not-forward') alreadyClosed.push(target.label)
    else {
      if (result?.reason === 'not-found') unresolved.push(target.label)
      else failed.push(target.label)
      return
    }
    // Closed Issues are re-evaluated too, so a repeat run repairs a Goal that
    // an earlier cascade left open.
    if (target.goalId)
      goalIssues.set(target.goalId, { issueId, goalId: target.goalId })
  })

  const completed: string[] = []
  const alreadyCompleted: string[] = []
  const stillOpen: string[] = []
  const goalFailures: string[] = []
  const labels = new Map(
    (
      await repository.listGoalLabels(params.tenantId, [...goalIssues.keys()])
    ).map((goal) => [goal.id, goal.key])
  )
  for (const { issueId, goalId } of goalIssues.values()) {
    const cascade = await cascadeGoalStatusForIssueSafely(
      params.tenantId,
      issueId,
      { organizationId: params.organizationId, allowReopen: false }
    )
    const label = labels.get(goalId) ?? goalId
    if (!cascade) goalFailures.push(label)
    else if (cascade.updated && cascade.nextStatus === 'completed')
      completed.push(label)
    else if (cascade.nextStatus === 'completed') alreadyCompleted.push(label)
    else stillOpen.push(label)
  }

  return [
    {
      name: 'issues',
      status: failed.length > 0 ? 'failed' : 'done',
      detail:
        `${merged} Moved to Done: ${listed(moved)}; already closed: ${listed(alreadyClosed)}; unresolved: ${listed(unresolved)}${failed.length > 0 ? `; could not close: ${failed.join(', ')} (close by hand)` : ''}. ${reasons.join(' ')}`.trim(),
    },
    {
      name: 'goals',
      status:
        goalFailures.length > 0
          ? 'failed'
          : goalIssues.size > 0
            ? 'done'
            : 'skipped',
      detail:
        goalIssues.size > 0
          ? `Completed: ${listed(completed)}; already completed: ${listed(alreadyCompleted)}; still open: ${listed(stillOpen)}${goalFailures.length > 0 ? `; could not evaluate: ${goalFailures.join(', ')} (close by hand)` : ''}.`
          : 'No Goal on the delivered Issues.',
    },
  ]
}
