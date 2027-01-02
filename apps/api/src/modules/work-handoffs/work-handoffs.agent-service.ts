import { createHash } from 'node:crypto'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  NO_PERSON_PROOF,
  personOfNewSession,
} from '../agent-sessions/agent-session.owner.js'
import { attributeExecutionRuntime } from '../ai-catalog/index.js'
import {
  isBriefClosedForAttempts,
  roleForBriefKind,
} from '../delivery/brief-attempts.js'
import { HANDOFF_RUNTIME_PROVIDER } from '../delivery/handoff-runtime.js'
import {
  cascadeBriefExecutionBoundSafely,
  mapBriefPlacementTxError,
  createExecutionInTransaction,
  openOrFindRunForIssue,
  prepareBriefAttempt,
  resolveRun,
  retrieveBriefRecord,
  runIsMutable,
  UNPLANNED_ACTOR_ID,
  writeExecutionReport,
  type OpenDecisionBlocker,
  type ServiceResult,
} from '../delivery/index.js'
import * as developmentLinks from '../development-links/index.js'
import {
  claimIssue,
  claimRefusal,
  releaseForExecutions,
} from '../issue-claims/index.js'
import { resolveIssue } from '../issues/index.js'
import { keyWorks, type HandoffAgent } from './work-handoffs.agent-auth.js'
import * as agentRepository from './work-handoffs.agent-repository.js'
import type { HandoffItemRow } from './work-handoffs.agent-repository.js'
import {
  briefMarkdown,
  decisionsMarkdown,
  nextAgentItem,
  serializeAgentHandoff,
  serializeAgentItem,
  type AgentItem,
} from './work-handoffs.agent-serializers.js'
import * as repository from './work-handoffs.repository.js'

const log = getLogger('work-handoffs')

export type ItemAnswer = { item: AgentItem; next: AgentItem | null }
export type FinishInput = {
  report: string
  result: 'completed' | 'partial' | 'failed'
  pullRequestUrl: string | null
}

type Failure = { data: null; error: ProjectsError }

function fail(...args: Parameters<typeof getError>): Failure {
  return { data: null, error: getError(...args) }
}

function now(): bigint {
  return toDbUnixSeconds(nowUnixSeconds())
}

export async function readHandoff(agent: HandoffAgent) {
  const row = await repository.retrieveHandoff(agent.tenantId, agent.handoffId)
  return row
    ? { data: serializeAgentHandoff(row), error: null }
    : fail('projects/handoff-key-invalid')
}

export async function readBrief(
  agent: HandoffAgent,
  position: number
): Promise<ServiceResult<string>> {
  const item = await agentRepository.findItem(
    agent.tenantId,
    agent.handoffId,
    position
  )
  const brief =
    item &&
    (await agentRepository.retrieveBriefText(agent.tenantId, item.briefId))
  return brief
    ? { data: briefMarkdown(brief), error: null }
    : fail('projects/work-handoff-item-not-found')
}

export async function readDecisions(agent: HandoffAgent): Promise<string> {
  return decisionsMarkdown(
    await agentRepository.listPlanDecisions(agent.tenantId, agent.handoffId)
  )
}

/** One item with its handoff and session locked, and its session open. */
type OpenItem = {
  tx: Prisma.TransactionClient
  row: repository.WorkHandoffRow
  item: HandoffItemRow
  executionId: string
  timestamp: bigint
}
/** Runs once the change is committed, such as moving the Issue on. */
type AfterCommit = () => Promise<unknown>

/** Leaves the transaction with an answer, so nothing of a refused step stays. */
class RefusedStep extends Error {
  constructor(readonly answer: Failure) {
    super(answer.error.code)
  }
}

/**
 * Runs one step on an item, and starts a waiting item first. The key is checked
 * again under the lock, because the handoff may have closed in the meantime.
 */
async function changeItem(
  agent: HandoffAgent,
  position: number,
  options: { allowFinished: boolean },
  step: (open: OpenItem) => Promise<AfterCommit[]>
): Promise<ServiceResult<ItemAnswer>> {
  const { tenantId, handoffId } = agent
  const found = await agentRepository.findItem(tenantId, handoffId, position)
  if (!found) return fail('projects/work-handoff-item-not-found')
  const plan = found.status === 'waiting' ? await planStart(agent, found) : null
  const after: AfterCommit[] = []

  const refuse = (...args: Parameters<typeof getError>): never => {
    throw new RefusedStep(fail(...args))
  }
  let answer: ItemAnswer
  try {
    answer = await repository.withTransaction(async (tx) => {
      const timestamp = now()
      const row = await repository.lockHandoff(tx, tenantId, handoffId)
      if (
        !row ||
        !keyWorks(row, agent.keyHash, timestamp, options.allowFinished)
      )
        return refuse('projects/handoff-key-invalid')
      const session = row.items.find((entry) => entry.position === position)
      if (session?.executionId)
        await repository.lockSessions(tx, tenantId, [session.executionId])
      const item = await agentRepository.findItem(
        tenantId,
        handoffId,
        position,
        tx
      )
      if (!item) return refuse('projects/work-handoff-item-not-found')
      const params = { item: position }
      if (item.status === 'released')
        return refuse('projects/work-handoff-item-released', { params })
      if (item.status === 'finished' && !options.allowFinished)
        return refuse('projects/work-handoff-item-finished', { params })

      let { executionId } = item
      if (item.status === 'waiting') {
        if (!plan) throw new RefusedStep(unavailable(item))
        if (plan.error !== null) throw new RefusedStep(plan)
        const { run } = plan.data
        executionId = await startItem(tx, agent, item, plan.data, timestamp)
        const startedId = executionId
        after.push(() =>
          cascadeBriefExecutionBoundSafely(tenantId, run.id, startedId)
        )
      }
      if (!executionId) throw new RefusedStep(unavailable(item))
      after.push(...(await step({ tx, row, item, executionId, timestamp })))

      const updated = await repository.retrieveHandoff(tenantId, handoffId, tx)
      const changed = updated?.items.find(
        (entry) => entry.position === position
      )
      if (!updated || !changed)
        return refuse('projects/work-handoff-item-not-found')
      return { item: serializeAgentItem(changed), next: nextAgentItem(updated) }
    })
  } catch (error) {
    if (error instanceof RefusedStep) return error.answer
    const refused = mapBriefPlacementTxError(error) ?? claimRefusal(error)
    if (!refused) throw error
    return forAgent(refused, position)
  }
  for (const run of after) await run()
  return { data: answer, error: null }
}

export function startHandoffItem(agent: HandoffAgent, position: number) {
  return changeItem(
    agent,
    position,
    { allowFinished: false },
    async ({ tx, item, executionId, timestamp }) => {
      if (item.status === 'blocked') {
        await agentRepository.updateItem(tx, agent.tenantId, item.id, {
          status: 'working',
          updatedAt: timestamp,
        })
        await agentRepository.recordActivity(
          tx,
          agent.tenantId,
          executionId,
          timestamp
        )
      }
      return []
    }
  )
}

/** Progress, or the reason an item is blocked. A blocked Brief is not failed. */
export function reportHandoffItem(
  agent: HandoffAgent,
  position: number,
  status: 'working' | 'blocked',
  message: string
) {
  return changeItem(
    agent,
    position,
    { allowFinished: false },
    async ({ tx, item, executionId, timestamp }) => {
      await agentRepository.updateItem(tx, agent.tenantId, item.id, {
        status,
        message,
        messageAt: timestamp,
        updatedAt: timestamp,
      })
      await agentRepository.recordActivity(
        tx,
        agent.tenantId,
        executionId,
        timestamp,
        message
      )
      return []
    }
  )
}

const OUTCOMES = {
  completed: { status: 'completed', sessionOutcome: 'completed' },
  partial: { status: 'completed', sessionOutcome: 'handed_off' },
  failed: { status: 'failed', sessionOutcome: 'failed' },
} as const

/** Saves the final report and ends the session, or replaces an earlier report. */
export function finishHandoffItem(
  agent: HandoffAgent,
  position: number,
  input: FinishInput
) {
  return changeItem(agent, position, { allowFinished: true }, async (open) => {
    const { tx, row, item, executionId, timestamp } = open
    const { tenantId } = agent
    const settle = await saveReport(agent, open, input)
    const pullRequestUrl = input.pullRequestUrl ?? item.pullRequestUrl
    const first = item.status !== 'finished'
    if (settle || first || pullRequestUrl !== item.pullRequestUrl)
      await agentRepository.updateItem(tx, tenantId, item.id, {
        status: 'finished',
        pullRequestUrl,
        ...(first ? { finishedAt: timestamp } : {}),
        updatedAt: timestamp,
      })
    if (settle || first) {
      await agentRepository.recordActivity(tx, tenantId, executionId, timestamp)
      await agentRepository.endExecution(
        tx,
        tenantId,
        executionId,
        OUTCOMES[input.result],
        timestamp
      )
      await releaseForExecutions(
        tx,
        tenantId,
        [executionId],
        'ended',
        timestamp
      )
    }
    const others = row.items.filter((other) => other.id !== item.id)
    if (
      row.status === 'open' &&
      others.every(
        (other) => !repository.OPEN_ITEM_STATUSES.includes(other.status)
      )
    )
      await repository.updateHandoff(tx, tenantId, row.id, {
        status: 'closed',
        closeReason: 'finished',
        closedAt: timestamp,
        updatedAt: timestamp,
      })
    return [
      ...(settle ? [settle] : []),
      ...(input.pullRequestUrl
        ? [() => linkPullRequest(agent, item, input.pullRequestUrl!)]
        : []),
    ]
  })
}

/**
 * Writes the report unless the latest one is the same, and returns what moves
 * the Brief and the Issue on after the commit; null when nothing was written.
 */
async function saveReport(
  agent: HandoffAgent,
  { tx, item, executionId }: OpenItem,
  { report, result }: FinishInput
): Promise<AfterCommit | null> {
  const digest = createHash('sha256').update(report, 'utf8').digest('hex')
  const source = `work-handoff:${item.id}:${digest}`
  const latest = await agentRepository.latestFinalReport(
    tx,
    agent.tenantId,
    executionId
  )
  if (latest?.sourceRef?.startsWith(source) && latest.result === result)
    return null
  // The same text can come back after another report, or with another result.
  const earlier = await agentRepository.countReportsBySource(
    tx,
    agent.tenantId,
    executionId,
    source
  )
  const written = await writeExecutionReport(
    agent.organizationId,
    executionId,
    {
      status: 'final',
      result,
      bodyMarkdown: report,
      sourceRef: earlier ? `${source}:${earlier + 1}` : source,
      ...(latest ? { supersedesReportId: latest.id } : {}),
    },
    tx
  )
  if (written.result.error !== null) {
    log.warn({ code: written.result.error.code }, 'handoff_report_refused')
    throw new RefusedStep(unavailable(item))
  }
  return written.settle
}

/** Links the pull request to the Issue. A failure never loses the report. */
async function linkPullRequest(
  agent: HandoffAgent,
  item: HandoffItemRow,
  url: string
): Promise<void> {
  if (!item.issueId) return
  try {
    const links = await developmentLinks.list(
      agent.organizationId,
      item.issueId
    )
    const externalId = developmentLinks.canonicalExternalId('pull-request', url)
    // A link that GitHub already reported on knows more than this one would.
    if (
      links.data?.some(
        (link) =>
          link.kind === 'pull-request' &&
          (link.url === url || link.externalId === externalId)
      )
    )
      return
    const linked = await developmentLinks.create(
      agent.organizationId,
      item.issueId,
      { kind: 'pull-request', url }
    )
    if (linked.error !== null)
      log.warn({ code: linked.error.code }, 'handoff_pull_request_not_linked')
  } catch (error) {
    log.warn({ err: error }, 'handoff_pull_request_not_linked')
  }
}

function unavailable(item: { position: number }): Failure {
  return fail('projects/work-handoff-item-unavailable', {
    params: { item: item.position },
  })
}

/**
 * Says a refusal in words the agent can act on. The usual texts speak to an
 * orchestrator and may name Runs, sessions or people outside the handoff.
 */
function forAgent(error: ProjectsError, position: number): Failure {
  const next = 'Say so in your final message and go on with the next item.'
  if (error.code === 'projects/brief-blocked-by-decision') {
    const { blockers } = error.details as { blockers: OpenDecisionBlocker[] }
    const names = blockers
      .map(({ displayId, title }) =>
        displayId ? `${displayId} "${title}"` : `"${title}"`
      )
      .join(', ')
    return fail(error.code, {
      message: `Item ${position} waits for an open Decision: ${names}. ${next}`,
    })
  }
  if (error.code === 'projects/brief-closed')
    return fail(error.code, {
      message: `The Brief of item ${position} is already closed. ${next}`,
    })
  log.warn({ code: error.code, position }, 'handoff_item_unavailable')
  return unavailable({ position })
}

type StartPlan = {
  brief: NonNullable<Awaited<ReturnType<typeof retrieveBriefRecord>>>
  issue: Awaited<ReturnType<typeof resolveIssue>>
  run: NonNullable<Awaited<ReturnType<typeof resolveRun>>['data']>
  attempt: NonNullable<Awaited<ReturnType<typeof prepareBriefAttempt>>['data']>
  attribution: Awaited<ReturnType<typeof attributeExecutionRuntime>>
}

/**
 * Finds where a waiting item starts: the Brief's own Run while it is open, else
 * an open Run of the Issue. The start checks the Run and the Brief again.
 */
async function planStart(
  { tenantId }: HandoffAgent,
  item: HandoffItemRow
): Promise<Failure | { data: StartPlan; error: null }> {
  const timestamp = now()
  const brief = await retrieveBriefRecord(tenantId, item.briefId)
  if (!brief) return unavailable(item)
  if (isBriefClosedForAttempts(brief))
    return forAgent(getError('projects/brief-closed'), item.position)
  const issue = item.issueId ? await resolveIssue(tenantId, item.issueId) : null
  const own = brief.runId ? await resolveRun(tenantId, brief.runId) : null
  const run =
    own?.data && runIsMutable(own.data)
      ? own.data
      : issue &&
        (await openOrFindRunForIssue(
          tenantId,
          issue,
          brief.title,
          item.handoff.createdByUserId,
          timestamp
        ))
  if (!run) return unavailable(item)
  const attempt = await prepareBriefAttempt(tenantId, brief, run, { timestamp })
  if (attempt.error !== null) return forAgent(attempt.error, item.position)
  const attribution = await attributeExecutionRuntime(tenantId, {
    harnessKey: item.handoff.harnessKey,
    harnessVersion: null,
    routeKey: null,
    modelKey: null,
    rawModelIdentifier: item.handoff.model || null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
  })
  return {
    data: { brief, issue, run, attempt: attempt.data, attribution },
    error: null,
  }
}

/** Opens the session of an item, claims its Issue and marks it as working. */
async function startItem(
  tx: Prisma.TransactionClient,
  agent: HandoffAgent,
  item: HandoffItemRow,
  { brief, issue, run, attempt, attribution }: StartPlan,
  timestamp: bigint
): Promise<string> {
  const { tenantId } = agent
  const { harnessKey: harness, model } = item.handoff
  const executionId = generateId('execution')
  // An outside agent proves no person: its handoff key is all it has.
  const personUserId = await personOfNewSession({
    ...NO_PERSON_PROOF,
    hasParent: false,
    parentPersonUserId: null,
  })
  const created = await createExecutionInTransaction(
    {
      ...attribution,
      personUserId,
      id: executionId,
      tenantId,
      runId: run.id,
      assignedIssueId: issue?.id ?? null,
      stepId: attempt.stepId,
      briefId: brief.id,
      parentExecutionId: null,
      delegationDepth: 0,
      sourceRef: `work-handoff:${item.id}`,
      sessionTitle: brief.title,
      lastServerActivityAt: timestamp,
      continuationOfExecutionId: attempt.continuationOfExecutionId,
      harnessSessionId: null,
      role: roleForBriefKind(brief.kind),
      harnessKey: attribution.harnessKey ?? harness,
      rawModelIdentifier: model || null,
      status: 'running',
      startedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
      placeBrief: {
        briefId: brief.id,
        updatedAt: timestamp,
        requireOpen: true,
        ...(attempt.issuing ? { briefStatusUpdate: attempt.issuing } : {}),
      },
      event: {
        id: generateId('deliveryEvent'),
        eventType: 'execution.created',
        actorType: 'system',
        metadata: { origin: 'work-handoff', harness },
        occurredAt: timestamp,
      },
      afterCreate: async () => {
        await agentRepository.createHandoffBinding(tx, {
          tenantId,
          executionId,
          provider: HANDOFF_RUNTIME_PROVIDER,
          harness,
          model: model || null,
          timestamp,
        })
        // The project's standing Issue holds work without an Issue; nobody claims it.
        if (!issue || issue.creatorActorId === UNPLANNED_ACTOR_ID) return
        await claimIssue(tx, {
          organizationId: agent.organizationId,
          tenantId,
          projectId: issue.projectId ?? run.projectId,
          issueId: issue.id,
          runId: run.id,
          executionId,
          harnessKey: harness,
          ownerUserId: item.handoff.createdByUserId,
          scopePaths: brief.scopePaths,
          join: true,
          timestamp,
        })
      },
    },
    tx
  )
  if (!created) throw new RefusedStep(unavailable(item))
  await agentRepository.updateItem(tx, tenantId, item.id, {
    status: 'working',
    executionId,
    startedAt: timestamp,
    updatedAt: timestamp,
  })
  return executionId
}
