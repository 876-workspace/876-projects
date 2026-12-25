import { acquireOperationLockSchema, operationLockLeaseSchema } from './types/operation-locks.js'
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
    /** Workers running or starting on the daemon, including non-board workers. */
    workers: z.number().int().nonnegative().optional(),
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
  ended: z.array(
    z.object({ key: z.string(), state: executionRequestStateSchema })
  ),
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

/** A live orchestrator running on a machine. */
export const executionBoardOrchestratorSchema = z.object({
  executionId: z.string(),
  parentExecutionId: z.string().optional(),
  /** On an independent orchestrator: the session that launched it. */
  launchedByExecutionId: z.string().optional(),
  runId: z.string(),
  issueId: z.string(),
  issueIdentifier: z.string().nullable(),
  harness: z.string().nullable(),
  title: z.string().nullable(),
  runningWorkers: z.number().int().min(0),
  ageSeconds: z.number(),
  memoryMb: z.number().int().min(0).nullable().optional(),
  ownerUserId: z.string().nullable().optional(),
  ownerName: z.string().nullable().optional(),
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
  executionId: z.string().nullable(),
  protected: z.boolean(),
  protectedReason: z.string().nullable(),
})
export type ExecutionBoardObservedProcess = z.infer<
  typeof executionBoardObservedProcessSchema
>

/** A queue request as the board shows it: owner and a short account ref, no lease or attempt. */
export const executionBoardRequestSchema = executionRequestSchema
  .omit({ leaseId: true, attemptNumber: true })
  .extend({
    harness: z.string().optional(),
    model: z.string().optional(),
    runtime: z.string().optional(),
    blockRef: z.string().optional(),
    executionId: z.string().optional(),
    ownerUserId: z.string().nullable().optional(),
    ownerName: z.string().nullable().optional(),
  })
export type ExecutionBoardRequest = z.infer<typeof executionBoardRequestSchema>

/** An Issue held by a live session, with the person it works for. */
export const executionBoardClaimSchema = z.object({
  issueIdentifier: z.string().nullable(),
  executionId: z.string(),
  /** On an independent orchestrator's claim: the session that launched it. */
  launchedByExecutionId: z.string().optional(),
  ownerUserId: z.string().nullable(),
  ownerName: z.string().nullable(),
  state: z.enum(['running', 'idle', 'stalled', 'ended']),
  ageSeconds: z.number().nonnegative(),
  claimedAt: z.number(),
  expiresAt: z.number().nullable(),
})
export type ExecutionBoardClaim = z.infer<typeof executionBoardClaimSchema>

export const executionBoardMachineSchema = z.object({
  machineId: z.string(),
  /** `Private machine` for another member's private machine. */
  label: z.string(),
  online: z.boolean(),
  /** True for another member's private machine: only `runningCount` is shown, no processes, memory or accounts. */
  private: z.literal(true).optional(),
  runningCount: z.number().int().min(0).optional(),
  /** Memory the machine reports as available; null while offline or unsampled. */
  freeMemoryMb: z.number().int().min(0).nullable().optional(),
  /** Unix time of the machine snapshot that supplied available memory. */
  memorySampledAt: z.number().int().nonnegative().nullable().optional(),
  workerHeadroom: z
    .object({
      workers: z.number().int().nonnegative(),
      maxWorkers: z.number().int().nonnegative().nullable(),
    })
    .nullable()
    .optional(),
  /** Worker slots available according to daemon headroom and current board reservations. */
  slotsFree: z.number().int().min(0).nullable().optional(),
  /** False while offline, draining, under memory pressure or out of slots. */
  acceptingWork: z.boolean().optional(),
  orchestrators: z.array(executionBoardOrchestratorSchema).optional(),
  observedProcesses: z.array(executionBoardObservedProcessSchema).optional(),
  requests: z.array(executionBoardRequestSchema),
})
export type ExecutionBoardMachine = z.infer<typeof executionBoardMachineSchema>

export const releaseQueueClaimSchema = acquireOperationLockSchema.pick({ holderExecutionId: true, ttlSeconds: true }).strict()
export const releaseQueueLeaseSchema = operationLockLeaseSchema.pick({ holderExecutionId: true, ttlSeconds: true, fencingToken: true }).strict()
export const releaseQueueEnqueueSchema = releaseQueueLeaseSchema.extend({
  numbers: z.array(z.number().int().positive().max(2147483647)).min(1).max(100),
})
export const releaseQueueFinishSchema = releaseQueueLeaseSchema.extend({
  deploymentId: z.string().trim().min(1).max(200),
})
export const releaseQueueResultSchema = z.object({
  numbers: z.array(z.number().int().positive()),
  tag: z.string().optional(),
})
export const executionBoardReleaseQueueSchema = z.object({
  repositoryId: z.string(),
  name: z.string(),
  owner: z.object({
    executionId: z.string().nullable(),
    machineId: z.string().nullable(),
    expiresAt: z.number().int(),
  }).nullable(),
  pendingNumbers: z.array(z.number().int()),
  morePending: z.boolean(),
})
export const executionBoardReleaseQueuesSchema = z.object({
  releaseQueues: z.array(executionBoardReleaseQueueSchema),
  moreReleaseQueues: z.boolean(),
})
export type ExecutionBoardReleaseQueues = z.infer<typeof executionBoardReleaseQueuesSchema>
export type ExecutionBoardReleaseQueue = z.infer<typeof executionBoardReleaseQueueSchema>
export type ReleaseQueueClaim = z.input<typeof releaseQueueClaimSchema>
export type ReleaseQueueLease = z.input<typeof releaseQueueLeaseSchema>
export type ReleaseQueueEnqueue = z.input<typeof releaseQueueEnqueueSchema>
export type ReleaseQueueFinish = z.input<typeof releaseQueueFinishSchema>

/** The board: every member's agents, claims and requests; private machines redacted. */
export const executionBoardSchema = z.object({
  /** ISO time the server built this board. */
  generatedAt: z.string().optional(),
  claims: z.array(executionBoardClaimSchema).optional(),
  machines: z.array(executionBoardMachineSchema),
  releaseQueues: z.array(executionBoardReleaseQueueSchema).optional(),
  moreReleaseQueues: z.boolean().optional(),
})
export type ExecutionBoard = z.infer<typeof executionBoardSchema>

export const executionRequestEnvelopeSchema = z.object({
  request: executionRequestSchema,
})
