import type { CleanupReceiptStep } from '@876/projects'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveIssue } from '../issues/index.js'
import {
  isHeldBrief,
  isOpenCompletionBriefStatus,
} from './delivery.completion.js'
import * as planService from './delivery.plan-service.js'
import * as repository from './delivery.repository.js'
import { resolveDeliveredIssues } from './delivery.run-closeout.js'
import { cascadeBriefTerminalSafely } from './delivery.status-cascade.js'

export type FinalizeBriefsParams = {
  organizationId: string
  tenantId: string
  runId: string
  runIssueId: string
  prTitle?: string | null
  prBody?: string | null
  /** How the pull request is named in the note on a closed Brief. */
  prLabel: string
  mergeConfirmed: boolean
  /** Briefs the caller says this pull request delivered. */
  requestedKeys: readonly string[]
  dryRun: boolean
}

export type FinalizeBriefsResult = {
  /** Null when the Run has no open or held Brief to report. */
  step: CleanupReceiptStep | null
  /** Briefs closed now, or that a real run would close. */
  closedBriefIds: string[]
}

export function completeBriefsCommand(runId: string, keys: readonly string[]) {
  return `eight76 run finalize --run ${runId} --complete-briefs ${keys.join(',')}`
}

/**
 * A Brief is delivered when every Issue of its Plan phase is Done or is
 * delivered by the pull request. A phase with no Issue proves nothing.
 */
async function phaseIssuesDelivered(
  tenantId: string,
  briefId: string,
  deliveredIssueIds: ReadonlySet<string>
): Promise<boolean> {
  const issueIds = await repository.listBriefPhaseIssueIds(tenantId, briefId)
  if (issueIds.length === 0) return false
  for (const issueId of issueIds) {
    if (deliveredIssueIds.has(issueId)) continue
    const issue = await resolveIssue(tenantId, issueId)
    if (issue?.status !== 'done') return false
  }
  return true
}

/**
 * Completes the open Briefs a merged pull request delivered, with their steps,
 * and reports every other open or held Brief on the Run. A Brief with a live
 * worker is never completed, and a held Brief is never completed.
 */
export async function closeDeliveredBriefs(
  params: FinalizeBriefsParams
): Promise<FinalizeBriefsResult> {
  const { tenantId, runId, dryRun } = params
  const [briefRows, steps] = await Promise.all([
    repository.listBriefsByRun(tenantId, runId),
    repository.listStepsByRun(tenantId, runId),
  ])
  const briefs = briefRows.filter((brief) => brief.runId === runId)
  const requested = new Set(params.requestedKeys)
  const unfinished = briefs.filter(
    (brief) => brief.status !== 'completed' && brief.status !== 'failed'
  )
  const held = unfinished.filter((brief) => isHeldBrief(brief, steps))
  const candidates = unfinished.filter(
    (brief) =>
      !held.includes(brief) &&
      (isOpenCompletionBriefStatus(brief.status) || requested.has(brief.key))
  )
  const unknown = [...requested].filter(
    (key) => !briefs.some((brief) => brief.key === key)
  )
  if (!candidates.length && !held.length && !unknown.length)
    return { step: null, closedBriefIds: [] }

  const delivered = params.mergeConfirmed
    ? new Set((await resolveDeliveredIssues(params)).targets.keys())
    : new Set<string>()
  const closed: { id: string; key: string }[] = []
  const left: string[] = []
  const live: { key: string; executionIds: string[] }[] = []
  const failed: string[] = []
  for (const brief of candidates) {
    if (!params.mergeConfirmed) {
      left.push(brief.key)
      continue
    }
    const workers = await repository.listLiveBriefExecutions(tenantId, brief.id)
    if (workers.length) {
      live.push({ key: brief.key, executionIds: workers.map((w) => w.id) })
      continue
    }
    if (
      !requested.has(brief.key) &&
      !(await phaseIssuesDelivered(tenantId, brief.id, delivered))
    ) {
      left.push(brief.key)
      continue
    }
    if (dryRun) {
      closed.push(brief)
      continue
    }
    const timestamp = toDbUnixSeconds(nowUnixSeconds())
    await repository.updateBrief(brief.id, {
      status: 'completed',
      closedAt: timestamp,
      updatedAt: timestamp,
    })
    closed.push(brief)
    const note = await planService.addBriefNote(
      params.organizationId,
      brief.id,
      {
        kind: 'progress',
        // TODO(guidance): the note recorded on a Brief that a merge closed.
        bodyMarkdown: `Closed by the merge of ${params.prLabel}.`,
      }
    )
    if (note.error) failed.push(`${brief.key} (note not recorded)`)
    if (!(await cascadeBriefTerminalSafely(tenantId, brief.id)))
      failed.push(`${brief.key} (step not updated)`)
  }

  // TODO(guidance): finalize text for the Briefs step.
  const sentences: string[] = []
  if (!params.mergeConfirmed)
    sentences.push('The merge is not confirmed, so no Brief was closed.')
  if (closed.length)
    sentences.push(
      `${dryRun ? 'Would close' : 'Closed'}: ${closed.map((b) => b.key).join(', ')}.`
    )
  if (left.length)
    sentences.push(
      `Left open: ${left.join(', ')}. If this pull request delivered them, run: ${completeBriefsCommand(runId, left)}`
    )
  for (const item of live)
    sentences.push(
      `Left open: ${item.key}, because a worker is still running. Stop it first: ${item.executionIds.map((id) => `eight76 cancel ${id}`).join(' ; ')}`
    )
  if (held.length)
    sentences.push(`On hold: ${held.map((b) => b.key).join(', ')}.`)
  if (unknown.length)
    sentences.push(`No Brief on this Run has the key ${unknown.join(', ')}.`)
  if (failed.length) sentences.push(`Not recorded: ${failed.join(', ')}.`)

  return {
    step: {
      name: 'briefs',
      status:
        unknown.length || failed.length
          ? 'failed'
          : !dryRun && closed.length
            ? 'done'
            : 'skipped',
      detail: sentences.join('\n'),
    },
    closedBriefIds: closed.map((brief) => brief.id),
  }
}
