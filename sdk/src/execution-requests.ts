import { z } from 'zod'

/** Every state of an execution request, from posting to its end (plan Phase 3). */
export const EXECUTION_REQUEST_STATES = [
  'requested',
  'queued',
  'blocked',
  'reserved',
  'starting',
  'running',
  'recovering',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const
export const executionRequestStateSchema = z.enum(EXECUTION_REQUEST_STATES)
export type ExecutionRequestState = z.infer<typeof executionRequestStateSchema>

/** Why a request waits. */
export const EXECUTION_REQUEST_REASONS = [
  'MACHINE_AT_CAPACITY',
  'MEMORY_PRESSURE',
  'INSUFFICIENT_MEMORY',
  'DEPENDENCY_PENDING',
  'ISSUE_CLAIMED',
  'SCOPE_CONFLICT',
  'OPERATION_LOCK_HELD',
  'ACCOUNT_AUTH_REQUIRED',
  'MACHINE_OFFLINE',
  'FAIR_SHARE',
] as const
export const executionRequestReasonSchema = z.enum(EXECUTION_REQUEST_REASONS)
export type ExecutionRequestReason = z.infer<
  typeof executionRequestReasonSchema
>

/** How a request's process ended. An out-of-memory kill is never `quota`. */
export const EXECUTION_EXIT_CLASSES = [
  'completed',
  'failed',
  'cancelled',
  'quota',
  'auth',
  'oom',
  'external-kill',
  'machine-lost',
  'unknown',
] as const
export const executionExitClassSchema = z.enum(EXECUTION_EXIT_CLASSES)
export type ExecutionExitClass = z.infer<typeof executionExitClassSchema>

const id = z.string().min(1).max(200)

export const executionRequestRouteSchema = z
  .object({ machineId: id, accountRef: id.nullish() })
  .strict()

/** Posting is idempotent per `key` (the child Execution id) within a Run. */
export const postExecutionRequestSchema = z
  .object({
    key: id,
    runId: id,
    parentExecutionId: id,
    briefId: id,
    machineId: id,
    memoryMb: z.number().int().min(64).max(262_144),
    after: z.array(id).max(50).default([]),
    join: z.boolean().optional(),
    accountRef: id.nullish(),
    /** Other machines and accounts `--move` may use. */
    routes: z.array(executionRequestRouteSchema).max(30).default([]),
    repository: z.string().max(500).nullish(),
    branch: z.string().max(300).nullish(),
    scopePaths: z.array(z.string().max(500)).max(100).default([]),
  })
  .strict()
export type PostExecutionRequest = z.infer<typeof postExecutionRequestSchema>

export const executionRequestSchema = z.object({
  id: z.string(),
  key: z.string(),
  state: executionRequestStateSchema,
  reasonCode: executionRequestReasonSchema.nullable(),
  reasonDetail: z.string().nullable(),
  machineId: z.string().nullable(),
  orchestratorId: z.string(),
  runId: z.string(),
  issueId: z.string(),
  issueIdentifier: z.string().nullable(),
  memoryMb: z.number().nullable(),
  accountRef: z.string().nullable(),
  /** Seconds since the request was posted. */
  ageSeconds: z.number(),
  expiresAt: z.number().nullable(),
  /** Present while the request holds a reservation. */
  leaseId: z.string().nullable(),
  attemptNumber: z.number().nullable(),
})
export type ExecutionRequest = z.infer<typeof executionRequestSchema>

export const machineCapacitySchema = z
  .object({
    maxWorkers: z.number().int().min(1).max(256),
    availableMb: z.number().min(0),
    pressure: z.number().min(0).max(100),
    /** Memory (MB) used by observed external AI/MCP processes not managed by the dispatch queue. */
    observedMemoryMb: z.number().min(0).optional(),
  })
  .strict()

/** One claim round: the machine reports its real state and takes at most one request. */
export const claimExecutionRequestSchema = z
  .object({
    capacity: machineCapacitySchema,
    /** Requests whose process this machine can see running right now. */
    live: z
      .array(
        z
          .object({
            key: id,
            pid: z.number().int().nullish(),
            startTime: z.string().max(100).nullish(),
          })
          .strict()
      )
      .max(500)
      .default([]),
    /** The requests this machine can start (it holds their launch); others are not considered. */
    keys: z.array(id).max(500).optional(),
    /** Waits only the machine knows (operation locks, signed-out account, a local dependency). */
    holds: z
      .array(
        z
          .object({
            key: id,
            code: z.enum([
              'OPERATION_LOCK_HELD',
              'ACCOUNT_AUTH_REQUIRED',
              'DEPENDENCY_PENDING',
            ]),
            detail: z.string().max(300),
          })
          .strict()
      )
      .max(500)
      .default([]),
  })
  .strict()
export type ClaimExecutionRequest = z.infer<typeof claimExecutionRequestSchema>

export const claimResultSchema = z.object({
  claimed: executionRequestSchema.nullable(),
  /** Every request still waiting on this machine, with its reason. */
  waiting: z.array(executionRequestSchema),
  /** Requests the machine asked about that ended without it (expired or cancelled). */
  ended: z.array(z.object({ key: z.string(), state: executionRequestStateSchema })),
})
export type ClaimResult = z.infer<typeof claimResultSchema>

export const acknowledgeExecutionRequestSchema = z
  .object({
    leaseId: id,
    phase: z.enum(['starting', 'running']),
    pid: z.number().int().nullish(),
    startTime: z.string().max(100).nullish(),
  })
  .strict()
export type AcknowledgeExecutionRequest = z.infer<
  typeof acknowledgeExecutionRequestSchema
>

export const finishExecutionRequestSchema = z
  .object({
    leaseId: id.nullish(),
    exitClass: executionExitClassSchema,
    summary: z.string().max(500).nullish(),
  })
  .strict()
export type FinishExecutionRequest = z.infer<
  typeof finishExecutionRequestSchema
>

/** Gives a reservation back (the machine's own checks refused it); the request keeps its place. */
export const releaseExecutionRequestSchema = z
  .object({
    leaseId: id,
    reasonCode: executionRequestReasonSchema,
    reasonDetail: z.string().max(300),
  })
  .strict()
export type ReleaseExecutionRequest = z.infer<
  typeof releaseExecutionRequestSchema
>

export const moveExecutionRequestSchema = z
  .object({ machineId: id, accountRef: id.nullish() })
  .strict()
export type MoveExecutionRequest = z.infer<typeof moveExecutionRequestSchema>

/** A live top-level agent session (orchestrator) running on a machine. */
export const executionBoardOrchestratorSchema = z.object({
  executionId: z.string(),
  runId: z.string(),
  issueId: z.string(),
  issueIdentifier: z.string().nullable(),
  harness: z.string().nullable(),
  title: z.string().nullable(),
  runningWorkers: z.number().int().min(0),
  ageSeconds: z.number(),
  memoryMb: z.number().int().min(0).nullable().optional(),
})
export type ExecutionBoardOrchestrator = z.infer<
  typeof executionBoardOrchestratorSchema
>

/** An AI or MCP process started outside eight76 observed on a machine. */
export const executionBoardObservedProcessSchema = z.object({
  pid: z.number().int().positive(),
  harness: z.string(),
  cwd: z.string().nullable(),
  memoryMb: z.number().int().min(0).nullable(),
  ageSeconds: z.number().min(0).nullable(),
  account: z.string().nullable(),
  executionId: z.string().nullable(),
  protected: z.boolean(),
  protectedReason: z.string().nullable(),
})
export type ExecutionBoardObservedProcess = z.infer<
  typeof executionBoardObservedProcessSchema
>

export const executionBoardSchema = z.object({
  machines: z.array(
    z.object({
      machineId: z.string(),
      label: z.string(),
      online: z.boolean(),
      orchestrators: z.array(executionBoardOrchestratorSchema).optional(),
      observedProcesses: z.array(executionBoardObservedProcessSchema).optional(),
      requests: z.array(executionRequestSchema),
    })
  ),
})
export type ExecutionBoard = z.infer<typeof executionBoardSchema>

export const executionRequestEnvelopeSchema = z.object({
  request: executionRequestSchema,
})
