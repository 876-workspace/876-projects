import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import {
  compactAttempt,
  compactDecision,
  compactNote,
  formatAttempts,
  formatDecisions,
  isLiveStatus,
  orderDecisions,
  phaseNeedsSuccessor,
  truncate,
  VERIFY_STATE_NOTICE,
  type CompactAttempt,
  type CompactDecision,
  type CompactPhaseNote,
} from './delivery.phase-context.js'
import { isOpenDecision } from './delivery.status-cascade.js'
import { phaseRootBrief } from './brief-attempts.js'
import * as repository from './delivery.repository.js'
import { approvalLineForPlan } from './delivery.plan-approval.js'
import {
  buildScopeOverlapWarnings,
  collectBriefFamilyIds,
  isActiveBrief,
  type ScopeOverlapWarning,
} from './delivery.scope-overlap.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import * as takeover from './delivery.takeover-repository.js'

const PHASES_LIMIT = 50
const SESSIONS_PER_PHASE = 3
const SESSIONS_LOOKUP_LIMIT = 150
const DECISIONS_LIMIT = 30
const PHASE_DECISIONS_LOOKUP_LIMIT = 200
const REVIEW_LIMIT = 20
export const COORDINATOR_HISTORY_LIMIT = 5

export type CoordinatorEntry = {
  id: string
  planId: string
  executionId: string | null
  userId: string | null
  reason: string
  startedAt: number
  endedAt: number | null
}

export type WorkContextSession = {
  executionId: string
  title: string | null
  harness: string | null
  status: string
  live: boolean
}

export type WorkContextPhase = {
  id: string
  number: number
  name: string
  title: string
  status: string
  objectiveMarkdown: string
  issueIds: string[]
  /** Linked Issues that still exist, with their key and title. */
  issues: { id: string; identifier: string; title: string }[]
  currentBrief: {
    id: string
    title: string
    status: string
    runId: string | null
  } | null
  latestNote: CompactPhaseNote | null
  /** Latest attempt ended without completing and nothing is live on it. */
  needsSuccessor: boolean
  sessions: WorkContextSession[]
  /** Its Decisions: made in the phase, or naming it. */
  decisions: {
    id: string
    number: number | null
    displayId: string | null
    title: string
    status: string
    /** An open question: stored as proposed, and it holds the phase back. */
    open: boolean
  }[]
  /** Active briefs in the project whose scope overlaps the current brief. */
  overlaps: ScopeOverlapWarning[]
}

export type WorkContextPayload = {
  object: 'projects.work-context'
  plan: { id: string; projectId: string; title: string; summary: string | null }
  /** Set when the request named a phase; only that phase is listed. */
  focusPhaseId: string | null
  phases: WorkContextPhase[]
  decisions: CompactDecision[]
  reviewObligations: CompactAttempt[]
  coordinator: {
    current: CoordinatorEntry | null
    recentChanges: CoordinatorEntry[]
  }
  verifyNotice: string
  markdown: string
}

type CoordinatorRow = Awaited<
  ReturnType<typeof takeover.listCoordinators>
>[number]

function serializeCoordinator(row: CoordinatorRow): CoordinatorEntry {
  return {
    id: row.id,
    planId: row.planId,
    executionId: row.executionId,
    userId: row.userId,
    reason: truncate(row.reason, 500),
    startedAt: Number(row.startedAt),
    endedAt: nullableFromDbUnixSeconds(row.endedAt),
  }
}

function coordinatorSummary(
  coordinators: readonly CoordinatorRow[]
): WorkContextPayload['coordinator'] {
  const entries = coordinators.map(serializeCoordinator)
  return {
    current: entries.find((entry) => entry.endedAt === null) ?? null,
    recentChanges: entries.slice(0, COORDINATOR_HISTORY_LIMIT),
  }
}

function formatWorkContext(payload: Omit<WorkContextPayload, 'markdown'>) {
  const lines = [
    `# Plan: ${payload.plan.title}`,
    payload.plan.summary ? truncate(payload.plan.summary, 1500) : '',
    '',
    VERIFY_STATE_NOTICE,
    '',
    '## Coordinator',
  ]
  const { current, recentChanges } = payload.coordinator
  lines.push(
    current
      ? `Current: ${current.executionId ?? current.userId ?? 'unknown'} since ${new Date(current.startedAt * 1000).toISOString()} (${current.reason})`
      : 'No coordinator recorded. Claim with the plan.coordinator_claim workflow.'
  )
  for (const entry of recentChanges)
    lines.push(
      `- ${entry.executionId ?? entry.userId ?? 'unknown'}: ${entry.reason}${entry.endedAt === null ? ' (open)' : ''}`
    )
  lines.push('', '## Phases')
  for (const phase of payload.phases) {
    lines.push(
      `### ${phase.name}: ${phase.title} [${phase.status}]`,
      phase.currentBrief
        ? `Current brief: ${phase.currentBrief.id} ${phase.currentBrief.title} [${phase.currentBrief.status}]`
        : 'Current brief: none',
      phase.latestNote
        ? `Latest note [${phase.latestNote.kind}]: ${phase.latestNote.bodyMarkdown.replace(/\s+/g, ' ')}`
        : 'Latest note: none',
      `Needs successor: ${phase.needsSuccessor ? 'yes' : 'no'}`
    )
    for (const overlap of phase.overlaps)
      lines.push(
        `Scope overlaps ${overlap.phaseNumber ? `Phase ${overlap.phaseNumber} ` : ''}brief '${overlap.title}' on ${overlap.paths.join(', ')}`
      )
    for (const session of phase.sessions)
      lines.push(
        `- session ${session.executionId} ${session.title ?? ''} (${session.harness ?? 'unknown'}) ${session.status}`
      )
  }
  if (payload.decisions.length)
    lines.push('', '## Decisions', ...formatDecisions(payload.decisions))
  if (payload.reviewObligations.length)
    lines.push(
      '',
      '## Review obligations (completed, not accepted)',
      ...formatAttempts(payload.reviewObligations)
    )
  return lines.join('\n').slice(0, 12000)
}

export async function getWorkContext(
  organizationId: string,
  scope: { planId: string } | { phaseId: string }
): Promise<ServiceResult<WorkContextPayload>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const tenantId = tenant.data.id
  let planId: string
  let focusPhaseId: string | null = null
  if ('phaseId' in scope) {
    const phase = await takeover.retrievePhase(tenantId, scope.phaseId)
    if (!phase)
      return { data: null, error: getError('projects/plan-phase-not-found') }
    planId = phase.planId
    focusPhaseId = phase.id
  } else {
    planId = scope.planId
  }
  const plan = await takeover.retrievePlan(tenantId, planId)
  if (!plan) return { data: null, error: getError('projects/plan-not-found') }

  const allPhases = await takeover.listPlanPhases(
    tenantId,
    plan.id,
    PHASES_LIMIT
  )
  const phases = focusPhaseId
    ? allPhases.filter((phase) => phase.id === focusPhaseId)
    : allPhases
  const phaseIds = phases.map((phase) => phase.id)
  const [
    briefs,
    executions,
    review,
    decisions,
    phaseDecisions,
    coordinators,
    notes,
  ] = await Promise.all([
    phaseIds.length
      ? takeover.listPhaseBriefHeads(tenantId, phaseIds)
      : Promise.resolve([]),
    phaseIds.length
      ? takeover.listPhaseExecutions(tenantId, phaseIds, SESSIONS_LOOKUP_LIMIT)
      : Promise.resolve([]),
    takeover.listUnacceptedExecutions(
      tenantId,
      plan.id,
      phaseIds,
      REVIEW_LIMIT
    ),
    takeover.listPlanDecisions(
      tenantId,
      { projectId: plan.projectId, planId: plan.id, phaseId: focusPhaseId },
      100
    ),
    phaseIds.length
      ? takeover.listPhaseDecisions(
          tenantId,
          plan.projectId,
          phaseIds,
          PHASE_DECISIONS_LOOKUP_LIMIT
        )
      : Promise.resolve([]),
    takeover.listCoordinators(tenantId, plan.id, COORDINATOR_HISTORY_LIMIT),
    Promise.all(
      phaseIds.map(async (id) => ({
        id,
        rows: await takeover.listPhaseNotes(tenantId, id, 1),
      }))
    ),
  ])
  const noteByPhase = new Map(notes.map((entry) => [entry.id, entry.rows[0]]))
  const issueSummaries = new Map(
    (
      await takeover
        .listIssueSummaries(tenantId, [
          ...new Set(
            phases.flatMap((phase) => phase.issues.map((link) => link.issueId))
          ),
        ])
        .catch(() => [])
    ).map((issue) => [issue.id, issue])
  )
  const [activeBriefs, parentEdges] = await Promise.all([
    repository
      .listActiveProjectBriefs(tenantId, plan.projectId)
      .catch(() => []),
    repository
      .listProjectBriefParentEdges(tenantId, plan.projectId)
      .catch(() => []),
  ])
  const allEdges = parentEdges.length > 0 ? parentEdges : activeBriefs
  const overlapsFor = (briefId: string | undefined): ScopeOverlapWarning[] => {
    const own = activeBriefs.find((brief) => brief.id === briefId)
    if (!own || !isActiveBrief(own)) return []
    const family = collectBriefFamilyIds(allEdges, [
      own.id,
      ...(own.parentBriefId ? [own.parentBriefId] : []),
    ])
    return buildScopeOverlapWarnings(
      own,
      activeBriefs
        .filter((brief) => !family.has(brief.id))
        .map((brief) => ({
          ...brief,
          phaseNumber: brief.phase?.number ?? null,
        }))
    )
  }

  const payload: Omit<WorkContextPayload, 'markdown'> = {
    object: 'projects.work-context',
    plan: {
      id: plan.id,
      projectId: plan.projectId,
      title: plan.title,
      summary: plan.summary ? truncate(plan.summary, 2000) : null,
    },
    focusPhaseId,
    phases: phases.map((phase) => {
      const current = phaseRootBrief(
        briefs.filter((brief) => brief.phaseId === phase.id)
      )
      const latest = noteByPhase.get(phase.id)
      return {
        id: phase.id,
        number: phase.number,
        name: `Phase ${phase.number}`,
        title: phase.title,
        status: phase.status,
        objectiveMarkdown: truncate(phase.objectiveMarkdown, 500),
        issueIds: phase.issues.map((link) => link.issueId),
        issues: phase.issues.flatMap((link) => {
          const issue = issueSummaries.get(link.issueId)
          return issue
            ? [
                {
                  id: issue.id,
                  identifier: issue.identifier,
                  title: issue.title,
                },
              ]
            : []
        }),
        currentBrief: current
          ? {
              id: current.id,
              title: current.title,
              status: current.status,
              runId: current.runId,
            }
          : null,
        latestNote: latest ? compactNote(latest) : null,
        decisions: phaseDecisions
          .filter(
            (decision) =>
              decision.phaseId === phase.id ||
              decision.references.some((ref) => ref.targetId === phase.id)
          )
          .map((decision) => ({
            id: decision.id,
            number: decision.number,
            displayId:
              decision.number === null
                ? null
                : formatProjectDecisionNumber(decision.number),
            title: decision.title,
            status: decision.status,
            open: isOpenDecision(decision),
          })),
        needsSuccessor: phaseNeedsSuccessor(
          executions.filter((row) => row.brief?.phaseId === phase.id)
        ),
        overlaps: overlapsFor(current?.id),
        sessions: executions
          .filter((row) => row.brief?.phaseId === phase.id)
          .slice(0, SESSIONS_PER_PHASE)
          .map((row) => ({
            executionId: row.id,
            title: row.sessionTitle ?? row.brief?.title ?? null,
            harness: row.harnessKey,
            status: row.status,
            live: isLiveStatus(row.status),
          })),
      }
    }),
    decisions: orderDecisions(decisions)
      .slice(0, DECISIONS_LIMIT)
      .map(compactDecision),
    reviewObligations: review.map(compactAttempt),
    coordinator: coordinatorSummary(coordinators),
    verifyNotice: VERIFY_STATE_NOTICE,
  }
  const approval = await approvalLineForPlan(organizationId, plan.id)
  return {
    data: {
      ...payload,
      markdown: [approval, formatWorkContext(payload)]
        .filter(Boolean)
        .join('\n\n'),
    },
    error: null,
  }
}

export async function claimPlanCoordinator(
  organizationId: string,
  planId: string,
  input: { executionId: string; reason: string }
): Promise<ServiceResult<WorkContextPayload['coordinator']>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const tenantId = tenant.data.id
  const plan = await takeover.retrievePlan(tenantId, planId)
  if (!plan) return { data: null, error: getError('projects/plan-not-found') }
  const execution = await takeover.retrieveExecutionScope(
    tenantId,
    input.executionId
  )
  if (!execution || execution.run.projectId !== plan.projectId)
    return { data: null, error: getError('projects/execution-not-found') }
  await takeover.claimCoordinator({
    id: generateId('planCoordinator'),
    tenantId,
    planId: plan.id,
    executionId: execution.id,
    userId: null,
    reason: input.reason,
    now: toDbUnixSeconds(nowUnixSeconds()),
  })
  const rows = await takeover.listCoordinators(
    tenantId,
    plan.id,
    COORDINATOR_HISTORY_LIMIT
  )
  return { data: coordinatorSummary(rows), error: null }
}
