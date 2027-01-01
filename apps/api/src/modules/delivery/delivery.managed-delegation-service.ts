import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import {
  toDelegationStatus,
  launchRecipeSchema,
  type LaunchRecipe,
  type LaunchRecipeInput,
  type DelegationStatus,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { AgentTypeDefinition } from '@876/projects/agent-types'
import { resolveDelegationType } from './delivery.agent-type.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import {
  checkModelPolicy,
  describeFamilyUnknown,
} from '@876/projects/delegation-policy'
import { formatModelSelector, type BriefSize } from '@876/projects/preferences'
import type { DataLevel } from '@876/projects/contracts'
import { redactSecretsIn } from '@876/projects/secret-shapes'
import {
  attributeExecutionRuntime,
  resolveCatalogModel,
} from '../ai-catalog/index.js'
import {
  withParentRights,
  type SessionAnswer,
} from '../agent-sessions/agent-session.owner.js'
import {
  briefKindForRole,
  isBriefClosedForAttempts,
  resolveLatestBriefAttemptId,
} from './brief-attempts.js'
import {
  mapBriefPlacementTxError,
  resolveDelegationDepth,
  validateBriefPlacement,
} from './delivery.execution-service.js'
import {
  isTerminalExecutionStatus,
  isTerminalRunStatus,
  UNPLANNED_ACTOR_ID,
} from './delivery.lifecycle.js'
import type { RunRow } from './delivery.serializers.js'
import {
  readLaunchSettings,
  resolveRuleModel,
} from './delivery.launch-settings.js'
import * as repository from './delivery.repository.js'
import { resolveBriefIssueId } from './delivery.brief-issue.js'
import { checkDelegation } from './delivery.execution-policy-service.js'
import { advanceForDeliverySafely, resolveIssue } from '../issues/index.js'
import {
  claimIssue,
  claimRefusal,
  releaseForExecutions,
} from '../issue-claims/index.js'
import type {
  CreateDelegationBody,
  ListDelegationsQuery,
} from './delivery.schemas.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import {
  cascadeBriefExecutionBoundSafely,
  findOpenDecisionBlockersForBrief,
  formatOpenDecisionBlockerList,
} from './delivery.status-cascade.js'

const log = getLogger('delegations')

function now(): bigint {
  return BigInt(Math.floor(Date.now() / 1000))
}

/**
 * PROJ-220: names the closed Run and the way out, instead of the generic
 * "This run is closed" that left callers guessing which Run it meant.
 */
export function closedDelegationRunError(
  run: { id: string; status: string; number?: number; title?: string },
  callerRunId: string | null | undefined
) {
  if (assertRunMutable(run) === null) return null
  const label = run.number !== undefined ? `Run ${run.number}` : `Run ${run.id}`
  const next =
    callerRunId && callerRunId !== run.id
      ? `Delegate on your current Run (${callerRunId}) or pass --issue to start work on an open Issue.`
      : 'Pass --issue to delegate onto an open Issue, or start a new Run.'
  return getError('projects/run-immutable', {
    message: `${label} (${run.id}, ${run.status}) is closed and can no longer be changed. ${next}`,
  })
}

export interface DelegationCallerPrincipal {
  executionId: string
  runId: string
  role: 'worker' | 'orchestrator'
}

export function defaultBriefTitleFromTask(task: string): string {
  const singleLine = task.trim().replace(/\s+/g, ' ')
  return singleLine.slice(0, 80).trim() || 'Delegated task'
}

const TASK_ISSUE_REFS = /\b[A-Za-z][A-Za-z0-9]{1,9}-\d+\b/g

/** Distinct Issue identifiers a task names, in order, uppercased. */
export function issueRefsInTask(task: string): string[] {
  const seen = new Set<string>()
  const refs: string[] = []
  for (const match of task.matchAll(TASK_ISSUE_REFS)) {
    const ref = match[0].toUpperCase()
    if (seen.has(ref)) continue
    seen.add(ref)
    refs.push(ref)
  }
  return refs
}

/** The first Issue identifier a task names, uppercased, or null. */
export function issueRefInTask(task: string): string | null {
  return issueRefsInTask(task)[0] ?? null
}

async function resolveTaskIssue(
  tenantId: string,
  text: string
): Promise<Awaited<ReturnType<typeof resolveIssue>>> {
  for (const ref of issueRefsInTask(text).slice(0, 5)) {
    const candidate = await resolveIssue(tenantId, ref)
    if (candidate && candidate.creatorActorId !== UNPLANNED_ACTOR_ID) {
      return candidate
    }
  }
  return null
}

type BriefAttemptPlacement = {
  /** The Brief moves to the Run of this attempt. */
  moving: boolean
  stepId: string | null
  continuationOfExecutionId: string | null
  /** The status and issue time an unissued Brief takes with its first attempt. */
  issuing: { status: string; issuedAt: bigint } | null
}

/** Checks that a Brief may start an attempt in `run`, and what that changes. */
export async function prepareBriefAttempt(
  tenantId: string,
  brief: NonNullable<Awaited<ReturnType<typeof repository.retrieveBrief>>>,
  run: RunRow,
  options: { timestamp: bigint; allowOpenDecisions?: boolean }
): Promise<ServiceResult<BriefAttemptPlacement>> {
  const placementError = await validateBriefPlacement(tenantId, brief, run)
  if (placementError !== null) return { data: null, error: placementError }

  const moving = brief.runId !== run.id
  const stepId = moving ? null : brief.stepId
  if (options.allowOpenDecisions !== true) {
    const blockers = await findOpenDecisionBlockersForBrief(tenantId, {
      id: brief.id,
      runId: run.id,
      phaseId: brief.phaseId ?? null,
      stepId,
    })
    if (blockers.length > 0) {
      return {
        data: null,
        error: getError('projects/brief-blocked-by-decision', {
          params: {
            briefKey: brief.key,
            decisions: formatOpenDecisionBlockerList(blockers),
          },
          details: { briefId: brief.id, briefKey: brief.key, blockers },
        }),
      }
    }
  }
  const priorAttempts = await repository.listBriefExecutions(tenantId, brief.id)
  return {
    data: {
      moving,
      stepId,
      continuationOfExecutionId: resolveLatestBriefAttemptId(priorAttempts),
      issuing:
        brief.status === 'draft' || brief.issuedAt === null
          ? {
              status: brief.status === 'draft' ? 'ready' : brief.status,
              issuedAt:
                brief.issuedAt !== null
                  ? BigInt(brief.issuedAt)
                  : options.timestamp,
            }
          : null,
    },
    error: null,
  }
}

/** The Issue's open Run, or a new one; null when the Issue has no project. */
export async function openOrFindRunForIssue(
  tenantId: string,
  issue: NonNullable<Awaited<ReturnType<typeof resolveIssue>>>,
  title: string,
  createdByUserId: string | null | undefined,
  timestamp: bigint
): Promise<RunRow | null> {
  const issueRuns = await repository.listRunsByIssue(tenantId, issue.id)
  const openRun = issueRuns.find(
    (candidate) => !isTerminalRunStatus(candidate.status)
  )
  if (openRun) return openRun
  if (!issue.projectId) return null
  return repository.findOrCreateOpenRunForIssue({
    tenantId,
    issueId: issue.id,
    projectId: issue.projectId,
    title,
    createdByUserId: createdByUserId ?? null,
    timestamp,
  })
}

/**
 * A free-text launch is named after its task: a short first sentence with
 * parentheticals dropped, else the Issue's title.
 */
export function deriveTaskBriefTitle(
  task: string,
  issueTitle?: string | null
): string {
  const cleaned = firstSentenceOfTask(task)
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/\s+([.!?,;:])/g, '$1')
    .replace(/[.!?:;,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned)
    return (
      issueTitle?.trim().replace(/\s+/g, ' ').slice(0, 120) || 'Delegated task'
    )
  if (cleaned.length <= 80) return cleaned
  const cut = cleaned.slice(0, 80)
  const space = cut.lastIndexOf(' ')
  return (space > 40 ? cut.slice(0, space) : cut).trim()
}

/**
 * A task pointing at a local Brief file still creates its own server Brief.
 * Use only the basename as a display label; this does not resolve the file
 * or attach the worker to an Issue's phase Brief.
 */
function taskBriefFileTitle(task: string): string | null {
  const match = task
    .trim()
    .match(
      /^Do the Brief at\s+(?:"(\/[^"\r\n]+\.md)"|'(\/[^'\r\n]+\.md)'|(\/[^\s]+\.md))\.?$/i
    )
  const path = match?.[1] ?? match?.[2] ?? match?.[3]
  if (!path) return null
  const label = path
    .split('/')
    .at(-1)!
    .slice(0, -3)
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!label) return null
  return `Brief: ${label[0]!.toUpperCase()}${label.slice(1, 73)}`
}

function importedBriefPath(ref: string) {
  const normalized = ref.trim().replaceAll('\\', '/').replace(/^\.\//, '')
  const match = /^(.*)\/briefs\/([a-z0-9][a-z0-9_-]{0,119})\.md$/i.exec(
    normalized
  )
  if (!match) return null
  const folder = match[1]!
  const parts = folder.replace(/^\//, '').split('/')
  if (
    parts.some((part) => !part || part === '.' || part === '..') ||
    parts.length > 24
  )
    return null
  // Host paths contain a checkout prefix. Match only exact stored folder
  // refs against candidate suffixes, and reject an ambiguous match.
  return {
    key: match[2]!,
    planSourceRefs: parts.map(
      (_, index) => `plan:${parts.slice(index).join('/')}`
    ),
  }
}

export function firstSentenceOfTask(task: string): string {
  const normalized = task.trim().replace(/\s+/g, ' ')
  const match = normalized.match(/^(.+?[.!?])(?:\s|$)/)
  const sentence = match ? match[1]! : normalized
  return sentence.slice(0, 500).trim()
}

export function buildDelegationBriefKey(
  title: string,
  briefId: string
): string {
  const baseSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
  const suffix = briefId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(-10)
  return `${baseSlug || 'delegation'}-${suffix || 'brief'}`
}

/** Prisma gave up on a transaction that expired on a lock wait or hit a write conflict; it wrote nothing. */
function isAbortedTransaction(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2028' || error.code === 'P2034')
  )
}

function isSourceRefConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

function toStatusFromSnapshot(
  snapshot: repository.DelegationSnapshotRow
): DelegationStatus {
  return toDelegationStatus(
    {
      ...snapshot,
      briefRevisionId: snapshot.briefRevisionId ?? null,
      briefRevision: snapshot.briefRevision?.revision ?? null,
    },
    snapshot.runtimeBinding,
    snapshot.reports,
    snapshot.pendingAccessRequests
  )
}

/** Answers a retryable "busy" instead of a 500 when the database aborts a launch. */
export async function createDelegation(
  ...args: Parameters<typeof launchDelegation>
): Promise<ServiceResult<DelegationStatus>> {
  try {
    return await withParentRights(() => launchDelegation(...args))
  } catch (error) {
    if (!isAbortedTransaction(error)) throw error
    log.warn({ err: error }, 'delegation_transaction_aborted')
    return { data: null, error: getError('projects/database-busy') }
  }
}

async function launchDelegation(
  organizationId: string,
  body: CreateDelegationBody & { allowOpenDecisions?: boolean },
  callerPrincipal?: DelegationCallerPrincipal | null,
  actorUserId?: string | null,
  createdByUserId = actorUserId,
  /** Whether the caller may launch a worker for this session. */
  askParent?: (sessionId: string) => Promise<SessionAnswer>
): Promise<ServiceResult<DelegationStatus>> {
  const independent = body.independent === true
  // An independent launch escapes its launcher, so a delegated worker token
  // may not ask for one: only the person's own credentials, as for reparent.
  if (
    callerPrincipal &&
    (independent || callerPrincipal.executionId !== body.parentExecutionId)
  ) {
    return { data: null, error: getError('projects/forbidden') }
  }

  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const parent = body.parentExecutionId
    ? await repository.retrieveExecution(tenantId, body.parentExecutionId)
    : null
  if (!parent && (body.parentExecutionId || !independent)) {
    return {
      data: null,
      error: getError('projects/execution-parent-not-found'),
    }
  }

  const answer = parent && (await askParent?.(parent.id))
  if (answer?.error) return { data: null, error: answer.error }

  // The launcher of an independent one is recorded, not its parent: nothing
  // about its Run, its end or its lineage applies to the launch.
  const lineage = independent ? null : parent
  const sourceRef = body.clientRequestId
    ? `delegation:${parent?.id ?? 'independent'}:${body.clientRequestId}`
    : null
  if (sourceRef) {
    const existing = await repository.findDelegationSnapshotBySourceRef(
      tenantId,
      sourceRef
    )
    if (existing) {
      if (existing.parentExecutionId !== (lineage?.id ?? null)) {
        return {
          data: null,
          error: getError('projects/execution-source-conflict'),
        }
      }
      return { data: toStatusFromSnapshot(existing), error: null }
    }
  }

  if (
    lineage &&
    (isTerminalExecutionStatus(lineage.status) ||
      lineage.finishedAt != null ||
      lineage.sessionOutcome != null)
  ) {
    const endedStatus = lineage.sessionOutcome ?? lineage.status
    const message = `Launcher session ${lineage.id} has ended (${endedStatus}) and can no longer delegate. Start a new session before delegating.`
    return {
      data: null,
      error: getError('projects/delegation-execution-terminal', {
        param: 'parentExecutionId',
        message,
        description: message,
      }),
    }
  }

  const resolvedIssue = body.issue
    ? await resolveIssue(tenantId, body.issue)
    : null
  if (body.issue && !resolvedIssue) {
    return { data: null, error: getError('projects/issue-not-found') }
  }
  let effectiveIssue = resolvedIssue

  // An independent launch runs where its own work does, never on its
  // launcher's Run, so finalizing that Run cannot touch it.
  const launcherRun = async (): ReturnType<typeof resolveRun> => {
    if (lineage) return resolveRun(tenantId, lineage.runId)
    // TODO(guidance): refusal for an independent launch whose Brief and Issue give no Run.
    const message =
      'An independent launch needs a Brief or Issue with a Run of its own.'
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'briefId',
        message,
        description: message,
      }),
    }
  }

  const timestamp = now()
  const settingsByProject = new Map<
    string | null,
    ReturnType<typeof readLaunchSettings>
  >()
  const settingsFor = (projectId: string | null) => {
    const read =
      settingsByProject.get(projectId) ??
      readLaunchSettings(organizationId, projectId ?? undefined)
    settingsByProject.set(projectId, read)
    return read
  }
  // Opening a Run is the first write of a launch, so the rules come before it.
  const runForIssue = async (
    issue: NonNullable<typeof effectiveIssue>,
    title: string
  ): Promise<ServiceResult<RunRow | null>> => {
    const settings = await settingsFor(issue.projectId)
    if (settings.error !== null) return settings
    return {
      data: await openOrFindRunForIssue(
        tenantId,
        issue,
        title,
        createdByUserId,
        timestamp
      ),
      error: null,
    }
  }
  let targetRun: RunRow
  let briefId: string
  let briefTitle: string
  let briefKey: string | null = null
  let briefSize: BriefSize | null = null
  let briefStepId: string | null = null
  let briefScopePaths: string[] = []
  let briefDataLevel: DataLevel | null = null
  let role: string
  let agentType: AgentTypeDefinition
  let continuationOfExecutionId: string | null = null
  let newBrief:
    | NonNullable<
        Parameters<typeof repository.createManagedDelegation>[0]['newBrief']
      >
    | undefined
  let updateBrief:
    | NonNullable<
        Parameters<typeof repository.createManagedDelegation>[0]['updateBrief']
      >
    | undefined
  let placeBrief:
    | NonNullable<
        Parameters<typeof repository.createManagedDelegation>[0]['placeBrief']
      >
    | undefined

  if (body.briefId) {
    let brief = await repository.retrieveBrief(tenantId, body.briefId)
    const file = !brief ? importedBriefPath(body.briefId) : null
    if (file) {
      const contextRunId = body.runId ?? parent?.runId
      const contextRun = contextRunId
        ? await resolveRun(tenantId, contextRunId)
        : null
      if (contextRun && contextRun.error !== null) return contextRun
      const projectId = effectiveIssue?.projectId ?? contextRun?.data.projectId
      if (projectId)
        brief = await repository.findImportedBriefByPath(
          tenantId,
          projectId,
          file.key,
          file.planSourceRefs
        )
    }
    if (!brief) {
      return { data: null, error: getError('projects/brief-not-found') }
    }
    if (isBriefClosedForAttempts(brief)) {
      return {
        data: null,
        error: getError('projects/brief-closed', {
          params: { briefKey: brief.key, status: brief.status },
        }),
      }
    }

    // The attempt runs in the requested Run, else the Brief's own (or the
    // parent's when retrying a phase Brief whose previous Run closed), else
    // the parent's. Moving happens inside the attempt transaction.
    if (body.runId) {
      const run = await resolveRun(tenantId, body.runId)
      if (run.error !== null) return run
      targetRun = run.data
    } else if (brief.runId) {
      const run = await resolveRun(tenantId, brief.runId)
      if (run.error !== null) return run
      if (
        lineage &&
        brief.phaseId &&
        assertRunMutable(run.data) !== null &&
        lineage.runId !== brief.runId
      ) {
        const parentRun = await resolveRun(tenantId, lineage.runId)
        if (parentRun.error !== null) return parentRun
        targetRun = parentRun.data
      } else {
        targetRun = run.data
      }
    } else if (effectiveIssue) {
      const opened = await runForIssue(effectiveIssue, brief.title)
      if (opened.error !== null) return opened
      const issueRun = opened.data
      if (issueRun) {
        targetRun = issueRun
      } else {
        const run = await launcherRun()
        if (run.error !== null) return run
        targetRun = run.data
      }
    } else {
      const run = await launcherRun()
      if (run.error !== null) return run
      targetRun = run.data
    }

    if (!effectiveIssue) {
      const briefText = [brief.title, brief.objective, brief.bodyMarkdown]
        .filter((part): part is string => Boolean(part))
        .join(' ')
      if (issueRefsInTask(briefText).length > 0) {
        const runIssue = await resolveIssue(tenantId, targetRun.issueId)
        if (runIssue?.creatorActorId === UNPLANNED_ACTOR_ID) {
          effectiveIssue = await resolveTaskIssue(tenantId, briefText)
          if (
            effectiveIssue &&
            !body.runId &&
            (!brief.runId || Boolean(brief.phaseId))
          ) {
            const opened = await runForIssue(effectiveIssue, brief.title)
            if (opened.error !== null) return opened
            const issueRun = opened.data
            if (issueRun) targetRun = issueRun
          }
        }
      }
    }

    // Phase Issue, then a named Issue, then the Brief's Run, then this Run.
    const issueId = await resolveBriefIssueId(
      tenantId,
      brief,
      targetRun,
      resolvedIssue?.id ?? effectiveIssue?.id
    )
    if (issueId && issueId !== (effectiveIssue?.id ?? targetRun.issueId))
      effectiveIssue = await resolveIssue(tenantId, issueId)

    const immutable = closedDelegationRunError(targetRun, lineage?.runId)
    if (immutable !== null) return { data: null, error: immutable }

    const attempt = await prepareBriefAttempt(tenantId, brief, targetRun, {
      timestamp,
      allowOpenDecisions: body.allowOpenDecisions,
    })
    if (attempt.error !== null) return attempt
    continuationOfExecutionId = attempt.data.continuationOfExecutionId
    briefId = brief.id
    briefTitle = brief.title
    briefKey = brief.key
    briefSize = (brief.size as BriefSize | null) ?? null
    briefStepId = attempt.data.stepId
    briefScopePaths = brief.scopePaths
    briefDataLevel = (brief.dataLevel as DataLevel | null) ?? null
    const settings = await settingsFor(targetRun.projectId)
    if (settings.error !== null) return settings
    const typed = resolveDelegationType(settings.data.agentTypes, {
      name: body.role,
      briefKind: brief.kind,
      independent,
    })
    if (typed.error !== null) return typed
    agentType = typed.data
    role = agentType.base
    if (attempt.data.moving) {
      placeBrief = { briefId: brief.id, updatedAt: timestamp }
    }
    if (attempt.data.issuing) {
      updateBrief = {
        id: brief.id,
        ...attempt.data.issuing,
        updatedAt: timestamp,
      }
    }
  } else {
    const taskText = body.task?.trim()
    if (!taskText) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'task',
          description: 'Provide task or briefId when creating a delegation.',
        }),
      }
    }

    if (body.runId) {
      const run = await resolveRun(tenantId, body.runId)
      if (run.error !== null) return run
      targetRun = run.data
    } else if (effectiveIssue) {
      const opened = await runForIssue(
        effectiveIssue,
        // A Run is named after its Issue; only the Brief is named by task.
        body.title?.trim() || effectiveIssue.title.slice(0, 120)
      )
      if (opened.error !== null) return opened
      const issueRun = opened.data
      if (issueRun) {
        targetRun = issueRun
      } else {
        const run = await launcherRun()
        if (run.error !== null) return run
        targetRun = run.data
      }
    } else {
      const run = await launcherRun()
      if (run.error !== null) return run
      let resolvedTargetRun = run.data
      if (issueRefsInTask(taskText).length > 0) {
        const parentIssue = await resolveIssue(tenantId, run.data.issueId)
        if (parentIssue?.creatorActorId === UNPLANNED_ACTOR_ID) {
          const taskIssue = await resolveTaskIssue(tenantId, taskText)
          if (taskIssue) {
            effectiveIssue = taskIssue
            const opened = await runForIssue(
              taskIssue,
              body.title?.trim() || taskIssue.title.slice(0, 120)
            )
            if (opened.error !== null) return opened
            const issueRun = opened.data
            if (issueRun) resolvedTargetRun = issueRun
          }
        }
      }
      targetRun = resolvedTargetRun
    }

    const immutable = closedDelegationRunError(targetRun, lineage?.runId)
    if (immutable !== null) return { data: null, error: immutable }

    briefId = generateId('brief')
    const taskTitle = body.title?.trim() || taskBriefFileTitle(taskText)
    let titleIssue = effectiveIssue
    if (!taskTitle && !titleIssue) {
      const ref = issueRefInTask(taskText)
      titleIssue = ref ? await resolveIssue(tenantId, ref) : null
    }
    briefTitle = taskTitle || deriveTaskBriefTitle(taskText, titleIssue?.title)
    const settings = await settingsFor(targetRun.projectId)
    if (settings.error !== null) return settings
    const typed = resolveDelegationType(settings.data.agentTypes, {
      name: body.role ?? 'implementer',
      independent,
    })
    if (typed.error !== null) return typed
    agentType = typed.data
    role = agentType.base
    briefScopePaths = body.scopePaths ?? []
    briefDataLevel = body.dataLevel ?? null
    newBrief = {
      id: briefId,
      key: buildDelegationBriefKey(briefTitle, briefId),
      kind: briefKindForRole(role),
      title: briefTitle,
      bodyMarkdown: taskText,
      objective: firstSentenceOfTask(taskText),
      scopePaths: body.scopePaths ?? [],
      forbiddenPaths: body.forbiddenPaths ?? [],
      dataLevel: briefDataLevel,
      authorExecutionId: parent?.id ?? null,
      issuedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
      eventId: generateId('deliveryEvent'),
    }
  }

  // A worker may launch only types with a worker's authority; the resolved
  // base decides, so no setting can give a worker an orchestrator's.
  if (
    callerPrincipal &&
    agentType.authority === 'orchestrator' &&
    callerPrincipal.role !== 'orchestrator'
  ) {
    return { data: null, error: getError('projects/forbidden') }
  }

  const executionId = generateId('execution')
  const ancestry = await resolveDelegationDepth(
    tenantId,
    targetRun.id,
    executionId,
    lineage?.id ?? null
  )
  if ('error' in ancestry) return { data: null, error: ancestry.error }
  const settings = await settingsFor(targetRun.projectId)
  if (settings.error !== null) return settings
  const { rules } = settings.data
  if (
    ancestry.depth > Math.min(targetRun.delegationMaxDepth ?? 2, rules.maxDepth)
  ) {
    return { data: null, error: getError('projects/execution-max-depth') }
  }

  // Stored as its catalog key (D06), whatever name the launcher used.
  const requestedHarness = body.target?.harness
    ? harnessCatalogKey(body.target.harness)
    : null
  const requestedModel = body.target?.model ?? null
  // Without a model the route is chosen on the daemon, which checks every rule
  // (including model families from the catalog) against the route it picks.
  if (requestedModel) {
    const catalog = await resolveRuleModel({
      tenantId,
      rawModelIdentifier: requestedModel,
      harnessKey: requestedHarness,
      recordObservation: false,
    })
    const verdict = checkModelPolicy(
      {
        harnessKey: requestedHarness,
        modelKey: catalog.given.canonicalModelKey,
        rawModel: requestedModel,
        modelFamily: catalog.family.modelFamily,
      },
      rules,
      briefSize
    )
    if (!verdict.ok) {
      const model = requestedModel ?? requestedHarness ?? ''
      if (verdict.code === 'family-unknown') {
        // A resolved model with no family is an answer. No resolved model means
        // the catalog did not name a family, which is a temporary refusal.
        const catalogKnowsNoFamily =
          Boolean(catalog.family.canonicalModelKey) &&
          catalog.family.modelFamily == null
        const message = describeFamilyUnknown({
          model,
          rule: verdict.rule,
          reason: catalogKnowsNoFamily ? 'no-family' : 'lookup-failed',
        })
        return {
          data: null,
          error: catalogKnowsNoFamily
            ? getError('projects/model-not-allowed', { message })
            : getError('projects/launch-rules-unavailable', { message }),
        }
      }
      return {
        data: null,
        error:
          verdict.code === 'brief-too-large'
            ? getError('projects/brief-size-exceeds-route', {
                params: {
                  briefKey: briefKey ?? '',
                  size: briefSize ?? '',
                  model,
                  maxSize: verdict.maxSize,
                },
              })
            : getError('projects/model-not-allowed', {
                params: {
                  model,
                  allowed: rules.allowed.length
                    ? rules.allowed.map(formatModelSelector).join(', ')
                    : 'all except denied',
                },
              }),
      }
    }
  }
  // Execution rules decide before the Brief is released: a refused worker route
  // never reaches the Brief, the Run or the worker.
  const policy = await checkDelegation(organizationId, {
    run: {
      id: targetRun.id,
      projectId: targetRun.projectId,
      issueId: effectiveIssue?.id ?? targetRun.issueId,
    },
    brief: {
      id: body.briefId ?? null,
      scopePaths: briefScopePaths,
      dataLevel: briefDataLevel,
    },
    target: { harness: requestedHarness, model: requestedModel },
  })
  if (policy.error !== null) return { data: null, error: policy.error }
  const requestedEffort = body.target?.effort ?? null
  const requestedAccount = body.target?.account ?? null

  const attribution = await attributeExecutionRuntime(tenantId, {
    harnessKey: requestedHarness,
    harnessVersion: null,
    routeKey: null,
    modelKey: null,
    rawModelIdentifier: requestedModel,
    reasoningEffort: null,
    rawReasoningEffort: requestedEffort,
    modelProviderKey: null,
    gatewayProviderKey: null,
  })

  const bindingMetadata: Prisma.InputJsonObject = {
    ...(requestedAccount ? { requestedAccount } : {}),
    ...(body.after?.length ? { after: body.after } : {}),
    ...(body.join ? { join: true } : {}),
  }

  const targetIssueId = effectiveIssue?.id ?? targetRun.issueId
  const targetIssue =
    effectiveIssue ?? (await resolveIssue(tenantId, targetIssueId))
  const targetIsStanding = targetIssue?.creatorActorId === UNPLANNED_ACTOR_ID

  let snapshot: repository.DelegationSnapshotRow | null
  try {
    snapshot = await repository.createManagedDelegation({
      tenantId,
      runId: targetRun.id,
      ...(newBrief ? { newBrief } : {}),
      ...(updateBrief ? { updateBrief } : {}),
      ...(placeBrief ? { placeBrief } : {}),
      execution: {
        id: executionId,
        assignedIssueId: effectiveIssue?.id ?? targetRun.issueId,
        stepId: briefStepId,
        briefId,
        parentExecutionId: lineage?.id ?? null,
        launchedByExecutionId: independent ? (parent?.id ?? null) : null,
        delegationDepth: ancestry.depth,
        // A launch no session asked for is marked so it can read its own record.
        sourceRef:
          sourceRef ??
          (independent && !parent
            ? `delegation:independent:${executionId}`
            : null),
        sessionTitle: briefTitle,
        continuationOfExecutionId,
        continuationNote: redactSecretsIn(body.continuationNote ?? null),
        role,
        harnessKey: attribution.harnessKey ?? requestedHarness,
        modelKey: attribution.modelKey,
        rawModelIdentifier: requestedModel,
        reasoningEffort: attribution.reasoningEffort,
        rawReasoningEffort: requestedEffort,
        reasoningCanonical: attribution.reasoningCanonical,
        canonicalModelKey: attribution.canonicalModelKey,
        modelFamily: attribution.modelFamily,
        modelDeveloperOrgKey: attribution.modelDeveloperOrgKey,
        harnessOrgKey: attribution.harnessOrgKey,
        controllerHarnessKey: attribution.controllerHarnessKey,
        runtimeConfiguration: {
          ...attribution.runtimeConfiguration,
          agentType: { key: agentType.key, name: agentType.name },
        },
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      launchProvenance: {
        launchSource: 'delegation',
        requestedHarness,
        resolvedHarness: attribution.harnessKey,
        requestedModel,
        resolvedModel: attribution.modelKey,
        requestedEffort,
        resolvedEffort: attribution.reasoningCanonical ?? null,
        requestedAccess: null,
        resolvedAccess: null,
      },
      runtimeBinding: {
        provider: '876-daemon',
        authority: 'projects',
        runtimeStatus: 'pending',
        harness: requestedHarness,
        model: requestedModel,
        reasoningEffort: requestedEffort,
        metadata: Object.keys(bindingMetadata).length ? bindingMetadata : null,
        runtimeUpdatedAt: timestamp,
      },
      eventId: generateId('deliveryEvent'),
      beforeCreate: async (tx) => answer?.confirm(tx, tenantId),
      // The Issue claim, its conflict checks and the status move share the
      // delegation's transaction: a refused claim creates no worker.
      afterCreate: async (tx) => {
        if (createdByUserId && targetRun.createdByUserId === null)
          await repository.setOpenRunCreatorIfMissing(
            tx,
            tenantId,
            targetRun.id,
            createdByUserId
          )
        if (targetIsStanding) return
        const claimedProjectId =
          effectiveIssue?.projectId ?? targetRun.projectId
        await claimIssue(tx, {
          organizationId,
          tenantId,
          projectId: claimedProjectId,
          issueId: targetIssueId,
          runId: targetRun.id,
          executionId,
          parentExecutionId: lineage?.id ?? null,
          harnessKey: attribution.harnessKey ?? requestedHarness,
          accountLabel: body.accountLabel ?? null,
          ownerUserId: actorUserId ?? null,
          ownerName: body.holderName ?? null,
          machineId: body.machineId ?? null,
          scopePaths: briefScopePaths,
          repository: body.repository ?? null,
          branch: body.branch ?? null,
          join: body.join ?? false,
          timestamp,
        })
        let rebindParentFrom: { runId: string; issueId: string } | null = null
        if (
          lineage &&
          !lineage.parentExecutionId &&
          !lineage.briefId &&
          lineage.runId !== targetRun.id &&
          typeof tx.run?.findFirst === 'function'
        ) {
          const parentRun = await tx.run.findFirst({
            where: { tenantId, id: lineage.runId },
            select: {
              id: true,
              issueId: true,
              issue: { select: { creatorActorId: true } },
            },
          })
          if (parentRun?.issue?.creatorActorId === UNPLANNED_ACTOR_ID) {
            rebindParentFrom = {
              runId: parentRun.id,
              issueId: parentRun.issueId,
            }
          }
        }
        if (
          lineage &&
          rebindParentFrom &&
          typeof tx.execution?.update === 'function'
        ) {
          await tx.execution.update({
            where: { id: lineage.id },
            data: {
              runId: targetRun.id,
              assignedIssueId: null,
              updatedAt: timestamp,
            },
          })
          const movedIds = [lineage.id]
          if (typeof tx.execution?.findMany === 'function') {
            const openSubagents = await tx.execution.findMany({
              where: {
                tenantId,
                parentExecutionId: lineage.id,
                runId: rebindParentFrom.runId,
                briefId: null,
                finishedAt: null,
                sessionOutcome: null,
              },
              select: { id: true },
            })
            if (openSubagents.length > 0) {
              const subIds = openSubagents.map((sub) => sub.id)
              movedIds.push(...subIds)
              await tx.execution.updateMany({
                where: { tenantId, id: { in: subIds } },
                data: {
                  runId: targetRun.id,
                  assignedIssueId: null,
                  updatedAt: timestamp,
                },
              })
            }
          }
          if (typeof tx.runTask?.updateMany === 'function') {
            await tx.runTask.updateMany({
              where: {
                tenantId,
                assignedExecutionId: { in: movedIds },
                issueId: rebindParentFrom.issueId,
                planId: null,
                key: null,
              },
              data: {
                projectId: targetRun.projectId,
                issueId: targetRun.issueId,
                updatedAt: timestamp,
              },
            })
          }
          if (typeof tx.runTaskAttempt?.updateMany === 'function') {
            await tx.runTaskAttempt.updateMany({
              where: {
                tenantId,
                executionId: { in: movedIds },
                runId: rebindParentFrom.runId,
              },
              data: {
                runId: targetRun.id,
                updatedAt: timestamp,
              },
            })
          }
          if (typeof releaseForExecutions === 'function') {
            await releaseForExecutions(
              tx,
              tenantId,
              movedIds,
              'moved',
              timestamp
            )
          }
          await claimIssue(tx, {
            organizationId,
            tenantId,
            projectId: claimedProjectId,
            issueId: targetIssueId,
            runId: targetRun.id,
            executionId: lineage.id,
            parentExecutionId: null,
            harnessKey: lineage.harnessKey ?? null,
            accountLabel: null,
            ownerUserId: actorUserId ?? null,
            ownerName: body.holderName ?? null,
            machineId: body.machineId ?? null,
            scopePaths: [],
            repository: body.repository ?? null,
            branch: body.branch ?? null,
            join: true,
            timestamp,
          })
        }
      },
    })
  } catch (error) {
    const claimRefused = claimRefusal(error)
    if (claimRefused) return { data: null, error: claimRefused }
    const placementTxError = mapBriefPlacementTxError(error)
    if (placementTxError !== null) {
      return { data: null, error: placementTxError }
    }
    if (sourceRef && isSourceRefConflict(error)) {
      const existing = await repository.findDelegationSnapshotBySourceRef(
        tenantId,
        sourceRef
      )
      if (existing && existing.parentExecutionId === (lineage?.id ?? null)) {
        return { data: toStatusFromSnapshot(existing), error: null }
      }
      return {
        data: null,
        error: getError('projects/execution-source-conflict'),
      }
    }
    throw error
  }

  if (!snapshot) {
    return { data: null, error: getError('projects/run-immutable') }
  }

  await cascadeBriefExecutionBoundSafely(tenantId, targetRun.id, executionId, {
    organizationId,
  })

  // A started worker moves its unstarted Issues to In progress (forward only).
  if (!targetIsStanding) {
    await advanceForDeliverySafely(
      organizationId,
      effectiveIssue ? [effectiveIssue.id] : [targetRun.issueId],
      'in-progress',
      { type: 'agent', id: parent?.id ?? executionId }
    )
  }

  return { data: toStatusFromSnapshot(snapshot), error: null }
}

export async function listDelegations(
  organizationId: string,
  parentExecutionId: string,
  query: ListDelegationsQuery = {},
  callerPrincipal?: DelegationCallerPrincipal | null
): Promise<ServiceResult<DelegationStatus[]>> {
  if (callerPrincipal && callerPrincipal.executionId !== parentExecutionId) {
    return { data: null, error: getError('projects/forbidden') }
  }

  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const parent = await repository.retrieveExecution(tenantId, parentExecutionId)
  if (!parent) {
    return { data: null, error: getError('projects/execution-not-found') }
  }

  const rows = await repository.listDelegationSnapshotsByParent(
    tenantId,
    parent.id,
    query.taskId
  )
  return {
    data: rows.map(toStatusFromSnapshot),
    error: null,
  }
}

/** Assemble the target-machine fields with the canonical pending Execution. */
export async function buildLaunchRecipe(
  organizationId: string,
  parentExecutionId: string,
  input: LaunchRecipeInput,
  callerPrincipal?: DelegationCallerPrincipal | null
): Promise<ServiceResult<LaunchRecipe>> {
  if (callerPrincipal && callerPrincipal.executionId !== parentExecutionId)
    return { data: null, error: getError('projects/forbidden') }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const snapshot = await repository.retrieveDelegationSnapshot(
    tenant.data.id,
    input.executionId
  )
  // An independent launch has no parent: its launcher builds the recipe, or
  // the launch itself when no session launched it.
  const owner =
    snapshot?.parentExecutionId ??
    snapshot?.launchedByExecutionId ??
    (snapshot?.sourceRef?.startsWith('delegation:independent:')
      ? snapshot.id
      : null)
  if (!snapshot || owner !== parentExecutionId)
    return { data: null, error: getError('projects/execution-not-found') }
  if (
    snapshot.runtimeBinding?.runtimeStatus !== 'pending' ||
    snapshot.status !== 'queued'
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'A launch recipe requires a pending Execution.',
      }),
    }
  return {
    data: launchRecipeSchema.parse({
      ...input,
      executionId: snapshot.id,
      label: snapshot.id,
      after: toStatusFromSnapshot(snapshot).after ?? [],
    }),
    error: null,
  }
}
