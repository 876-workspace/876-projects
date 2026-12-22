import type { RunFinalizeDocumentation } from '@876/projects'
import {
  isOpenCompletionBriefStatus,
  resolveResultCompletionBlockers,
} from './delivery.completion.js'
import { readRunCompletionState } from './delivery.finalization-repository.js'
import {
  isTerminalExecutionStatus,
  TRANSITIONS_TO_VERIFYING,
} from './delivery.lifecycle.js'
import { listSupersededPlanIds } from '../plans/index.js'
import * as repository from './delivery.repository.js'
import { completeBriefsCommand } from './delivery.run-finalize-briefs.js'

const LISTED_LIMIT = 10

// TODO(guidance): every sentence in this file is text finalize shows people.

type CountedDecision = {
  id: string
  status?: string | null
  planId?: string | null
}

const DECISION_STATUS_ORDER = ['accepted', 'proposed', 'rejected', 'superseded']

/**
 * Says how many Decisions have each status. A proposed Decision of a superseded
 * Plan is not open: the Plan that replaced it holds the current choice.
 */
export async function describeDecisions(params: {
  tenantId: string
  projectId: string
  decisions: readonly CountedDecision[]
  approval: () => Promise<string | null>
}): Promise<string> {
  const unique = [
    ...new Map(params.decisions.map((item) => [item.id, item])).values(),
  ]
  const planIds = [
    ...new Set(
      unique
        .filter((item) => item.status === 'proposed' && item.planId)
        .map((item) => item.planId!)
    ),
  ]
  const superseded = new Set(
    planIds.length ? await listSupersededPlanIds(params.tenantId, planIds) : []
  )
  const counted = unique.filter(
    (item) => !(item.status === 'proposed' && superseded.has(item.planId ?? ''))
  )
  const counts = DECISION_STATUS_ORDER.map((status) => ({
    status,
    count: counted.filter((item) => item.status === status).length,
  })).filter((entry) => entry.count > 0)
  const sentences = [
    counts.length
      ? `${counted.length} Decision(s): ${counts.map((e) => `${e.count} ${e.status}`).join(', ')}.`
      : `${counted.length} Decision(s).`,
  ]
  const open = counted.filter((item) => item.status === 'proposed').length
  if (open > 0) {
    sentences.push(
      (await params.approval()) === 'human'
        ? `${open} need your approval. Approve them on the project's Decisions page in the web app.`
        : `${open} are still open. A person accepts them on the project's Decisions page in the web app.`
    )
  }
  const ignored = unique.length - counted.length
  if (ignored > 0)
    sentences.push(
      `${ignored} open Decision(s) of a superseded Plan are not counted.`
    )
  return sentences.join(' ')
}

type Requirement = {
  id: string
  rule: string
  tier: string
  kind: string
  label: string
  paths?: string[]
  suggestedUnitKey: string | null
}

function settlingCall(requirement: Requirement, runId: string): string {
  const path = requirement.paths?.[0] ?? ''
  const write = `docs.write ${JSON.stringify({
    units: [
      {
        unitKey: requirement.suggestedUnitKey,
        kind: requirement.kind,
        sources: [{ path }],
      },
    ],
  })}`
  // A contract page cannot be waived, and neither can a removed source.
  if (requirement.tier === 'contract' || requirement.rule === 'source-removed')
    return write
  return `${write} or, when no page changes, docs.check ${JSON.stringify({
    run: runId,
    paths: [path],
    noImpact: [{ path, reason: '<why no page changes>' }],
  })}`
}

export function describeDocumentation(
  runId: string,
  requirements: readonly Requirement[],
  rejected: readonly { path: string; message: string }[]
): { detail: string; documentation: RunFinalizeDocumentation } {
  const open = requirements.map((requirement) => ({
    requirementId: requirement.id,
    label: requirement.label,
    tier: requirement.tier,
    unitKey: requirement.suggestedUnitKey,
    paths: requirement.paths ?? [],
    call: settlingCall(requirement, runId),
  }))
  const lines = [
    `Documentation: ${open.length} open${rejected.length ? `, ${rejected.length} rejected no-impact reason(s)` : ''}.`,
  ]
  for (const item of open.slice(0, LISTED_LIMIT))
    lines.push(
      `- ${item.unitKey ?? item.label}, raised by ${item.paths.join(', ')}. Settle it: ${item.call}`
    )
  if (open.length > LISTED_LIMIT)
    lines.push(`${open.length - LISTED_LIMIT} more open are not shown.`)
  for (const item of rejected.slice(0, LISTED_LIMIT))
    lines.push(`Rejected: ${item.path}: ${item.message}`)
  if (rejected.length > LISTED_LIMIT)
    lines.push(`${rejected.length - LISTED_LIMIT} more rejected are not shown.`)
  return {
    detail: lines.join('\n'),
    documentation: { open, rejected: [...rejected] },
  }
}

type CompletionBlocker = ReturnType<
  typeof resolveResultCompletionBlockers
>[number]

function blockerSentence(
  blocker: CompletionBlocker,
  runId: string,
  briefKeys: ReadonlyMap<string, string>
): string {
  const ids = blocker.ids.join(', ')
  switch (blocker.kind) {
    case 'briefs': {
      const keys = blocker.ids.map((id) => briefKeys.get(id) ?? id)
      return `briefs: ${keys.join(', ')}. Close the delivered ones: ${completeBriefsCommand(runId, keys)}`
    }
    case 'executions':
      return `executions: ${ids}. Stop each one: ${blocker.ids.map((id) => `eight76 cancel ${id}`).join(' ; ')}`
    case 'checks':
      return `checks: ${ids}. Pass or waive each one: projects_write resource verification, action update.`
    case 'criteria':
      return `criteria: ${ids}. Pass or waive each one on the Issue page.`
    case 'steps':
      return `steps: ${ids}. Finish or cancel each one: projects_write resource run_step, action update.`
    case 'docs-gate-contracts':
    case 'docs-gate-all':
      return 'documentation: settle the requirements listed under docs-check.'
    case 'run-transition':
      return 'The Run cannot be completed from its current status.'
    default:
      return `${blocker.kind}: ${ids}.`
  }
}

/**
 * The blockers finalize would meet, read without writing. The state is first
 * moved on as finalize itself would move it: the Run advances to verifying,
 * open sessions end, and the delivered Briefs and their steps close. Returns
 * null when the Run's state cannot be read.
 */
export async function describeCompletionBlockers(params: {
  tenantId: string
  projectId: string
  runId: string
  finalizerExecutionId: string | undefined
  closedBriefIds: readonly string[]
}): Promise<string[] | null> {
  const { tenantId, runId } = params
  const state = await readRunCompletionState(tenantId, params.projectId, runId)
  if (!state) return null
  const closing = new Set(params.closedBriefIds)
  const briefs = (state.briefs ?? []).map((brief) =>
    closing.has(brief.id) ? { ...brief, status: 'completed' } : brief
  )
  const closedSteps = new Set(
    briefs.filter((b) => closing.has(b.id)).map((b) => b.stepId)
  )
  const status = state.run.status ?? ''
  const simulated = {
    ...state,
    run: {
      ...state.run,
      status: TRANSITIONS_TO_VERIFYING[status] ? 'verifying' : status,
    },
    executions: state.executions.map((execution) =>
      execution.id !== params.finalizerExecutionId &&
      !isTerminalExecutionStatus(execution.status)
        ? { ...execution, status: 'completed' }
        : execution
    ),
    briefs,
    steps: state.steps?.map((step) =>
      closedSteps.has(step.id) &&
      !['completed', 'canceled', 'held'].includes(step.status) &&
      briefs
        .filter((b) => b.stepId === step.id)
        .every((b) => !isOpenCompletionBriefStatus(b.status))
        ? { ...step, status: 'completed' }
        : step
    ),
    // Finalize records unfinished tasks and never stops on them.
    taskAttempts: [],
  }
  const blockers = resolveResultCompletionBlockers(
    simulated,
    'completed',
    params.finalizerExecutionId
  )
  if (!blockers.length) return []
  const briefKeys = new Map(
    blockers.some((blocker) => blocker.kind === 'briefs')
      ? (await repository.listBriefsByRun(tenantId, runId)).map(
          (brief) => [brief.id, brief.key] as const
        )
      : []
  )
  return blockers.map((blocker) => blockerSentence(blocker, runId, briefKeys))
}
