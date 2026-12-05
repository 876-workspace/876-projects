import { z } from 'zod'
import { dataLevelSchema } from './execution-policy.js'
import { createListSchema } from './list-schema.js'

export const DELEGATION_ROLES = [
  'orchestrator',
  'implementer',
  'researcher',
  'reviewer',
  'verifier',
  'planner',
  'documenter',
] as const
export const delegationRoleSchema = z.enum(DELEGATION_ROLES)
export type DelegationRole = z.infer<typeof delegationRoleSchema>

export const DELEGATION_STATUSES = [
  'queued',
  'starting',
  'running',
  'completed',
  'partial',
  'failed',
  'cancelled',
  'startup_failed',
  'lost',
] as const
export const delegationStatusValueSchema = z.enum(DELEGATION_STATUSES)
export type DelegationStatusValue = z.infer<typeof delegationStatusValueSchema>

export const DELEGATION_WORK_STATES = [
  'working',
  'waiting',
  'done',
  'none',
] as const
export const delegationWorkStateSchema = z.enum(DELEGATION_WORK_STATES)
export type DelegationWorkState = z.infer<typeof delegationWorkStateSchema>

export const delegationTargetSchema = z.strictObject({
  profile: z.string().trim().min(1).max(100).optional(),
  harness: z.string().trim().min(1).max(100).optional(),
  account: z.string().trim().min(1).max(200).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  effort: z.string().trim().min(1).max(50).optional(),
})
export type DelegationTarget = z.infer<typeof delegationTargetSchema>

export const createDelegationInputSchema = z
  .strictObject({
    parentExecutionId: z.string().trim().min(1),
    task: z.string().trim().min(1).max(100000).optional(),
    briefId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    role: delegationRoleSchema.optional(),
    runId: z.string().trim().min(1).optional(),
    issue: z.string().trim().min(1).max(200).optional(),
    scopePaths: z.array(z.string().trim().min(1).max(500)).max(200).optional(),
    forbiddenPaths: z
      .array(z.string().trim().min(1).max(500))
      .max(200)
      .optional(),
    dataLevel: dataLevelSchema.optional(),
    target: delegationTargetSchema.optional(),
    after: z.array(z.string().trim().min(1)).max(100).optional(),
    continuationNote: z.string().trim().min(1).max(10000).optional(),
    clientRequestId: z.string().trim().min(1).max(200).optional(),
    allowOpenDecisions: z.boolean().optional(),
    /** Issue claim details; `join` shares an Issue another Run has claimed. */
    accountLabel: z.string().trim().min(1).max(200).optional(),
    machineId: z.string().trim().min(1).max(200).optional(),
    repository: z.string().trim().min(1).max(300).optional(),
    branch: z.string().trim().min(1).max(300).optional(),
    join: z.boolean().optional(),
  })
  .refine((data) => Boolean(data.task || data.briefId), {
    message: 'Provide task or briefId when creating a delegation.',
    path: ['task'],
  })

export type CreateDelegationInput = z.input<typeof createDelegationInputSchema>

export const listDelegationsQuerySchema = z.strictObject({
  taskId: z.string().trim().min(1).optional(),
})
export type ListDelegationsQuery = z.infer<typeof listDelegationsQuerySchema>

export const delegationStatusSchema = z.object({
  taskId: z.string(),
  executionId: z.string(),
  briefId: z.string().nullable(),
  briefRevisionId: z.string().nullable().optional(),
  briefRevision: z.number().int().positive().nullable().optional(),
  runId: z.string(),
  status: delegationStatusValueSchema,
  workState: delegationWorkStateSchema,
  profile: z.string().optional(),
  requestedAccount: z.string().optional(),
  harness: z.string().optional(),
  model: z.string().optional(),
  summary: z.string().optional(),
  reportId: z.string().optional(),
  reportStatus: z.enum(['partial', 'final']).optional(),
  isSyntheticReport: z.boolean().optional(),
  accepted: z.boolean().optional(),
  latestTerminalStatus: z.string().optional(),
  latestTerminalAt: z.string().optional(),
  latestTerminalReason: z.string().optional(),
  hasPendingQuestion: z.boolean(),
  /** Executions this one waits for before it starts, as asked at creation. */
  after: z.array(z.string()).optional(),
  join: z.boolean().optional(),
  /** What each pending question asks and the command that answers it. */
  pendingQuestions: z
    .array(
      z.object({
        requestId: z.string(),
        capability: z.string(),
        issueId: z.string(),
        reason: z.string(),
        answer: z.string(),
      })
    )
    .optional(),
  waitTimedOut: z.boolean().optional(),
  goal: z.enum(['created', 'missing', 'unknown']).optional(),
})
export type DelegationStatus = z.infer<typeof delegationStatusSchema>

export const delegationStatusListSchema = createListSchema(
  delegationStatusSchema
)
export type DelegationStatusList = z.infer<typeof delegationStatusListSchema>

export interface DelegationStatusBindingInput {
  provider?: string | null
  authority?: string | null
  harness?: string | null
  model?: string | null
  reasoningEffort?: string | null
  runtimeStatus?: string | null
  runtimeUpdatedAt?: bigint | number | string | Date | null
  exitCode?: number | null
  terminationReason?: string | null
  metadata?: unknown
}

export interface DelegationStatusReportInput {
  id: string
  status: string
  result?: string | null
  kind?: string | null
  summary?: string | null
  sourceRef?: string | null
  sequence?: number | null
  submittedAt?: bigint | number | string | Date | null
}

export interface DelegationStatusAccessRequestInput {
  id?: string
  status?: string | null
  issueId?: string | null
  capability?: string | null
  reason?: string | null
}

/** The command that answers one pending access request. */
export function answerAccessRequestCommand(requestId: string): string {
  return `access_request.grant requestId=${requestId} approve=true (or approve=false to deny)`
}

export interface DelegationStatusExecutionInput {
  id: string
  runId: string
  briefId: string | null
  briefRevisionId?: string | null
  briefRevision?: { revision: number } | number | null
  status: string
  sessionStage?: string | null
  sessionOutcome?: string | null
  rawProfile?: string | null
  harnessKey?: string | null
  modelKey?: string | null
  rawModelIdentifier?: string | null
  reportSummary?: string | null
  reportResult?: string | null
  accepted?: boolean | null
  acceptedAt?: bigint | number | string | Date | null
  finishedAt?: bigint | number | string | Date | null
  terminationReason?: string | null
  launchProvenance?: {
    requestedHarness?: string | null
    resolvedHarness?: string | null
    requestedModel?: string | null
    resolvedModel?: string | null
  } | null
}

const TERMINAL_DELEGATION_STATUSES: ReadonlySet<DelegationStatusValue> =
  new Set([
    'completed',
    'partial',
    'failed',
    'cancelled',
    'startup_failed',
    'lost',
  ])

const TERMINAL_BINDING_STATUSES: ReadonlySet<string> = new Set([
  'exited',
  'startup_failed',
  'cancelled',
  'lost',
])

const TERMINAL_EXECUTION_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
  'canceled',
  'cancelled',
  'quota-exhausted',
  'killed',
  'interrupted',
])

function toIsoTimestamp(
  value: bigint | number | string | Date | null | undefined
): string | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value === 'string') return value
  if (value instanceof Date) return value.toISOString()
  const numeric = typeof value === 'bigint' ? Number(value) : value
  if (!Number.isFinite(numeric)) return undefined
  const millis = numeric < 1e11 ? numeric * 1000 : numeric
  return new Date(millis).toISOString()
}

function toSortableTimestamp(
  value: bigint | number | string | Date | null | undefined
): number {
  if (value === null || value === undefined) return 0
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function selectPrimaryReport(
  reports: readonly DelegationStatusReportInput[]
): DelegationStatusReportInput | undefined {
  const active = reports.filter((report) => report.status !== 'superseded')
  if (active.length === 0) return undefined
  const ordered = [...active].sort((a, b) => {
    if (a.status === 'final' && b.status !== 'final') return -1
    if (b.status === 'final' && a.status !== 'final') return 1
    const seqDiff = (b.sequence ?? 0) - (a.sequence ?? 0)
    if (seqDiff !== 0) return seqDiff
    return (
      toSortableTimestamp(b.submittedAt) - toSortableTimestamp(a.submittedAt)
    )
  })
  return ordered[0]
}

function isSyntheticRecoveryReport(
  report: DelegationStatusReportInput | undefined
): boolean {
  if (!report) return false
  if (report.kind === 'recovery') return true
  if (typeof report.sourceRef === 'string') {
    return (
      report.sourceRef.startsWith('daemon:recovery:') ||
      report.sourceRef.startsWith('server:recovery:')
    )
  }
  return false
}

function hasPendingAccessRequests(
  input: readonly DelegationStatusAccessRequestInput[]
): boolean {
  return input.some(
    (item) => item.status === undefined || item.status === 'pending'
  )
}

function resolveDelegationStatusValue(
  execution: DelegationStatusExecutionInput,
  binding: DelegationStatusBindingInput | null,
  report: DelegationStatusReportInput | undefined,
  synthetic: boolean
): DelegationStatusValue {
  const runtimeStatus = binding?.runtimeStatus ?? null
  const execStatus = execution.status
  const outcome = execution.sessionOutcome ?? null

  if (
    runtimeStatus === 'cancelled' ||
    execStatus === 'canceled' ||
    execStatus === 'cancelled' ||
    execStatus === 'killed' ||
    outcome === 'cancelled'
  ) {
    return 'cancelled'
  }

  if (
    report &&
    !synthetic &&
    (report.status === 'final' || TERMINAL_EXECUTION_STATUSES.has(execStatus))
  ) {
    if (
      report.result === 'partial' ||
      report.status === 'partial' ||
      outcome === 'handed_off' ||
      execution.reportResult === 'partial'
    ) {
      return 'partial'
    }
    if (
      report.result === 'failed' ||
      execStatus === 'failed' ||
      outcome === 'failed' ||
      execution.reportResult === 'failed'
    ) {
      return 'failed'
    }
    return 'completed'
  }

  if (runtimeStatus === 'startup_failed') {
    return 'startup_failed'
  }

  if (runtimeStatus === 'lost') {
    return 'lost'
  }

  const termReason =
    execution.terminationReason ?? binding?.terminationReason ?? null
  if (termReason?.startsWith('startup-timeout')) {
    return 'startup_failed'
  }
  if (termReason?.startsWith('lost')) {
    return 'lost'
  }

  const isTerminal =
    TERMINAL_EXECUTION_STATUSES.has(execStatus) ||
    execution.finishedAt != null ||
    outcome !== null ||
    (runtimeStatus !== null && TERMINAL_BINDING_STATUSES.has(runtimeStatus))

  if (isTerminal) {
    if (synthetic) {
      return 'failed'
    }
    if (
      outcome === 'handed_off' ||
      execution.reportResult === 'partial' ||
      report?.result === 'partial' ||
      report?.status === 'partial'
    ) {
      return 'partial'
    }
    if (
      execStatus === 'completed' &&
      outcome !== 'failed' &&
      execution.reportResult !== 'failed' &&
      runtimeStatus !== 'exited'
    ) {
      return 'completed'
    }
    if (
      execStatus === 'completed' &&
      runtimeStatus === 'exited' &&
      (outcome === 'completed' || execution.reportResult === 'completed')
    ) {
      return 'completed'
    }
    return 'failed'
  }

  if (runtimeStatus === 'starting') {
    return 'starting'
  }

  if (
    runtimeStatus === 'running' ||
    runtimeStatus === 'connected' ||
    execStatus === 'running'
  ) {
    return 'running'
  }

  return 'queued'
}

function resolveProfile(
  execution: DelegationStatusExecutionInput,
  binding: DelegationStatusBindingInput | null
): string | undefined {
  if (execution.rawProfile) return execution.rawProfile
  if (
    binding?.metadata &&
    typeof binding.metadata === 'object' &&
    !Array.isArray(binding.metadata)
  ) {
    const profile = (binding.metadata as { profile?: unknown }).profile
    if (typeof profile === 'string' && profile.trim().length > 0) {
      return profile
    }
  }
  return undefined
}

function resolveAfter(
  binding: DelegationStatusBindingInput | null
): string[] | undefined {
  const metadata = binding?.metadata
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))
    return undefined
  const after = (metadata as { after?: unknown }).after
  return Array.isArray(after) &&
    after.length > 0 &&
    after.every((id) => typeof id === 'string')
    ? (after as string[])
    : undefined
}

function resolveGoal(
  binding: DelegationStatusBindingInput | null
): 'created' | 'missing' | 'unknown' | undefined {
  if (
    binding?.metadata &&
    typeof binding.metadata === 'object' &&
    !Array.isArray(binding.metadata)
  ) {
    const goal = (binding.metadata as { goal?: unknown }).goal
    if (goal === 'created' || goal === 'missing' || goal === 'unknown') {
      return goal
    }
  }
  return undefined
}

/**
 * Produces the canonical delegation status shape shared by the delegations API,
 * orchestration status, daemon supervisor, and MCP delegate tools.
 */
export function toDelegationStatus(
  execution: DelegationStatusExecutionInput,
  binding: DelegationStatusBindingInput | null,
  reports: readonly DelegationStatusReportInput[],
  pendingAccessRequests: readonly DelegationStatusAccessRequestInput[]
): DelegationStatus {
  const resolvedBinding = binding
  const resolvedReports = reports
  const resolvedPending = pendingAccessRequests

  const primaryReport = selectPrimaryReport(resolvedReports)
  const synthetic = isSyntheticRecoveryReport(primaryReport)
  const hasPendingQuestion = hasPendingAccessRequests(resolvedPending)
  const pendingQuestions = resolvedPending
    .filter(
      (item) =>
        item.id !== undefined &&
        (item.status === undefined || item.status === 'pending')
    )
    .map((item) => ({
      requestId: item.id!,
      capability: item.capability ?? 'unknown',
      issueId: item.issueId ?? 'unknown',
      reason: item.reason ?? '',
      answer: answerAccessRequestCommand(item.id!),
    }))
  const status = resolveDelegationStatusValue(
    execution,
    resolvedBinding,
    primaryReport,
    synthetic
  )
  const isTerminal = TERMINAL_DELEGATION_STATUSES.has(status)

  let workState: DelegationWorkState
  if (isTerminal) {
    workState = 'done'
  } else if (hasPendingQuestion || execution.sessionStage === 'blocked') {
    workState = 'waiting'
  } else if (status === 'starting' || status === 'running') {
    workState = 'working'
  } else {
    workState = 'none'
  }

  const profile = resolveProfile(execution, resolvedBinding)
  const goal = resolveGoal(resolvedBinding)
  const after = resolveAfter(resolvedBinding)
  const metadata = resolvedBinding?.metadata
  const joinsIssueClaim =
    metadata && typeof metadata === 'object' && 'join' in metadata
      ? metadata.join === true
      : false
  const requestedAccount =
    metadata && typeof metadata === 'object' && 'requestedAccount' in metadata
      ? metadata.requestedAccount
      : undefined
  const harness =
    resolvedBinding?.harness ??
    execution.harnessKey ??
    execution.launchProvenance?.resolvedHarness ??
    execution.launchProvenance?.requestedHarness ??
    undefined
  const model =
    resolvedBinding?.model ??
    execution.rawModelIdentifier ??
    execution.modelKey ??
    execution.launchProvenance?.resolvedModel ??
    execution.launchProvenance?.requestedModel ??
    undefined
  const summary = primaryReport?.summary ?? execution.reportSummary ?? undefined
  const reportStatus =
    primaryReport?.status === 'final'
      ? ('final' as const)
      : primaryReport?.status === 'partial'
        ? ('partial' as const)
        : undefined
  const accepted =
    typeof execution.accepted === 'boolean'
      ? execution.accepted || execution.acceptedAt != null
      : execution.acceptedAt != null
        ? true
        : undefined

  const latestTerminalAt = isTerminal
    ? toIsoTimestamp(
        execution.finishedAt ?? resolvedBinding?.runtimeUpdatedAt ?? null
      )
    : undefined
  const latestTerminalReason = isTerminal
    ? (execution.terminationReason ??
      resolvedBinding?.terminationReason ??
      undefined)
    : undefined

  const briefRevisionNumber =
    typeof execution.briefRevision === 'number'
      ? execution.briefRevision
      : (execution.briefRevision?.revision ?? undefined)

  return {
    taskId: execution.id,
    executionId: execution.id,
    briefId: execution.briefId,
    ...(execution.briefRevisionId !== undefined
      ? { briefRevisionId: execution.briefRevisionId }
      : {}),
    ...(briefRevisionNumber !== undefined
      ? { briefRevision: briefRevisionNumber }
      : {}),
    runId: execution.runId,
    status,
    workState,
    ...(profile !== undefined ? { profile } : {}),
    ...(typeof requestedAccount === 'string' ? { requestedAccount } : {}),
    ...(harness !== undefined ? { harness } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(summary !== undefined ? { summary } : {}),
    ...(primaryReport?.id !== undefined ? { reportId: primaryReport.id } : {}),
    ...(reportStatus !== undefined ? { reportStatus } : {}),
    ...(primaryReport !== undefined ? { isSyntheticReport: synthetic } : {}),
    ...(accepted !== undefined ? { accepted } : {}),
    ...(isTerminal ? { latestTerminalStatus: status } : {}),
    ...(latestTerminalAt !== undefined ? { latestTerminalAt } : {}),
    ...(latestTerminalReason !== undefined ? { latestTerminalReason } : {}),
    ...(goal !== undefined ? { goal } : {}),
    ...(after !== undefined ? { after } : {}),
    ...(joinsIssueClaim ? { join: true } : {}),
    hasPendingQuestion,
    ...(pendingQuestions.length > 0 ? { pendingQuestions } : {}),
  }
}
