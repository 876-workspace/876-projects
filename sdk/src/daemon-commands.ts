import { z } from 'zod'

/** Allowlisted repo root scripts executable via remote heavy jobs. */
export const REMOTE_HEAVY_SCRIPTS = ['typecheck', 'test', 'build'] as const

export type RemoteHeavyScript = (typeof REMOTE_HEAVY_SCRIPTS)[number]

export const remoteHeavyScriptSchema = z.enum(REMOTE_HEAVY_SCRIPTS)

/** Allowlisted heavy queue classes for remote execution. */
export const REMOTE_HEAVY_CLASSES = ['check', 'test', 'build'] as const

export type RemoteHeavyJobClass = (typeof REMOTE_HEAVY_CLASSES)[number]

export const remoteHeavyJobClassSchema = z.enum(REMOTE_HEAVY_CLASSES)

export const DEFAULT_SCRIPT_JOB_CLASS: Record<
  RemoteHeavyScript,
  RemoteHeavyJobClass
> = {
  typecheck: 'check',
  test: 'test',
  build: 'build',
}

export const DAEMON_COMMAND_STATUSES = [
  'pending',
  'acknowledged',
  'running',
  'succeeded',
  'failed',
  'busy',
  'cancelled',
  'expired',
] as const

export type DaemonCommandStatus = (typeof DAEMON_COMMAND_STATUSES)[number]

export const daemonCommandStatusSchema = z.enum(DAEMON_COMMAND_STATUSES)

const TERMINAL_DAEMON_COMMAND_STATUSES: ReadonlySet<DaemonCommandStatus> =
  new Set(['succeeded', 'failed', 'busy', 'cancelled', 'expired'])

export function isTerminalDaemonCommandStatus(
  status: DaemonCommandStatus
): boolean {
  return TERMINAL_DAEMON_COMMAND_STATUSES.has(status)
}

export const DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS = 20 * 60_000
export const MAX_REMOTE_HEAVY_MAX_WAIT_MS = 60 * 60_000
export const MAX_DAEMON_OUTPUT_TAIL_CHARS = 32_768

const COMMIT_SHA_PATTERN = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const HEAVY_KEY_PATTERN = /^[a-z0-9._:/-]+$/i
const WORKSPACE_FILTER_PATTERN =
  /^(?:@[a-z0-9-]+\/[a-z0-9._-]+|(?:\.\/)?[a-z0-9_-]+(?:\/[a-z0-9._-]+)*)$/i
const TARGET_TOKEN_PATTERN = /^[A-Za-z0-9._/@:+-]+$/
const SCP_REMOTE_PATTERN =
  /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._/-]+$/
const UNSAFE_SHELL_OR_CONTROL = /[\s\u0000-\u001f\u007f`$;&|><()[\]{}\\'"]/

function isSafeRemoteUrl(value: string): boolean {
  if (!value || value.length > 500) return false
  if (value.startsWith('-') || value.includes('..')) return false
  if (UNSAFE_SHELL_OR_CONTROL.test(value)) return false
  if (/^(?:https?|ssh):\/\//i.test(value)) {
    try {
      const parsed = new URL(value)
      return (
        (parsed.protocol === 'https:' ||
          parsed.protocol === 'http:' ||
          parsed.protocol === 'ssh:') &&
        Boolean(parsed.hostname) &&
        !parsed.username.startsWith('-')
      )
    } catch {
      return false
    }
  }
  return SCP_REMOTE_PATTERN.test(value)
}

export const commitShaSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    COMMIT_SHA_PATTERN,
    'commitSha must be a 40- or 64-character hex commit SHA.'
  )

export const remoteRepositoryUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(
    isSafeRemoteUrl,
    'repositoryUrl must be a valid https, http, ssh, or git@ SCP remote URL.'
  )

export const workspaceFilterSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(
    WORKSPACE_FILTER_PATTERN,
    'workspaceFilter must be a workspace package name or relative package path.'
  )
  .refine(
    (value) => !value.startsWith('-') && !value.split('/').includes('..'),
    'workspaceFilter cannot contain parent traversal or option flags.'
  )

export const remoteHeavyTargetSchema = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(
    TARGET_TOKEN_PATTERN,
    'Target filter contains disallowed characters.'
  )
  .refine(
    (value) =>
      !value.startsWith('-') &&
      !value.startsWith('/') &&
      !value.includes('..') &&
      !value.includes('\\'),
    'Target filter cannot begin with - or / or contain parent traversal.'
  )

export const submitHeavyJobSchema = z
  .object({
    kind: z.literal('heavy_job').default('heavy_job'),
    machine: z.string().trim().min(1).max(160),
    repositoryId: z.string().trim().min(1).max(160).optional(),
    repositoryUrl: remoteRepositoryUrlSchema.optional(),
    commitSha: commitShaSchema,
    script: remoteHeavyScriptSchema,
    jobClass: remoteHeavyJobClassSchema.optional(),
    workspaceFilter: workspaceFilterSchema.optional(),
    targets: z.array(remoteHeavyTargetSchema).max(20).optional(),
    key: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(HEAVY_KEY_PATTERN, 'Heavy key contains disallowed characters.')
      .optional(),
    maxWaitMs: z
      .number()
      .int()
      .min(1_000)
      .max(MAX_REMOTE_HEAVY_MAX_WAIT_MS)
      .optional(),
    requestedByExecutionId: z.string().trim().min(1).max(160).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.repositoryId && !value.repositoryUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['repositoryUrl'],
        message: 'Either repositoryId or repositoryUrl is required.',
      })
    }
    if (value.targets && value.targets.length > 0 && value.script !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['targets'],
        message: 'Target filters are only allowed when script is test.',
      })
    }
  })

export type SubmitHeavyJobInput = z.input<typeof submitHeavyJobSchema>
export type ParsedSubmitHeavyJob = z.output<typeof submitHeavyJobSchema>

export const worktreeSetupSchema = z.object({
  branch: z.string().min(1).max(180).regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/).optional(),
  base: z.string().min(1).max(180).regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/).optional(),
  planFolder: z.string().max(180).regex(/^plans\/[A-Za-z0-9][A-Za-z0-9_-]*$/).optional(),
}).strict()
export type WorktreeSetup = z.infer<typeof worktreeSetupSchema>

export const submitDelegateStartSchema = z
  .object({
    kind: z.literal('delegate_start'),
    machine: z.string().trim().min(1).max(160),
    executionId: z.string().trim().min(1).max(200),
    runId: z.string().trim().min(1).max(200).optional(),
    cwd: z.string().trim().min(1).max(2000),
    install: z.boolean().optional(),
    worktree: z.boolean().optional(),
    worktreeSetup: worktreeSetupSchema.optional(),
    maxRuntimeMs: z.number().int().positive().max(86_400_000).optional(),
    maxWaitMs: z.number().int().positive().max(86_400_000).optional(),
    reportPath: z.string().trim().min(1).max(1000).optional(),
    grants: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    capabilities: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    requestedByExecutionId: z.string().trim().min(1).max(200).optional(),
  })
  .strict()

export type SubmitDelegateStartInput = z.input<typeof submitDelegateStartSchema>
export type ParsedSubmitDelegateStart = z.output<
  typeof submitDelegateStartSchema
>

export const delegateStartPayloadSchema = z
  .object({
    executionId: z.string().min(1).max(200),
    cwd: z.string().min(1).max(2000),
    install: z.boolean().optional(),
    worktree: z.boolean().optional(),
    worktreeSetup: worktreeSetupSchema.optional(),
    maxRuntimeMs: z.number().int().positive().max(86_400_000).optional(),
    maxWaitMs: z.number().int().positive().max(86_400_000).optional(),
    reportPath: z.string().min(1).max(1000).optional(),
    grants: z.array(z.string().min(1).max(120)).max(50).optional(),
    capabilities: z.array(z.string().min(1).max(120)).max(50).optional(),
  })
  .strict()

export type DelegateStartPayload = z.infer<typeof delegateStartPayloadSchema>

export const cancelCommandPayloadSchema = z
  .object({
    executionId: z.string().min(1).max(200),
    reason: z.string().max(1_000).optional(),
  })
  .strict()

export type CancelCommandPayload = z.infer<typeof cancelCommandPayloadSchema>

export const heavyJobPayloadSchema = z
  .object({
    repositoryId: z.string().nullable(),
    repositoryUrl: remoteRepositoryUrlSchema,
    commitSha: commitShaSchema,
    script: remoteHeavyScriptSchema,
    jobClass: remoteHeavyJobClassSchema,
    workspaceFilter: workspaceFilterSchema.nullable(),
    targets: z.array(remoteHeavyTargetSchema).max(20),
    key: z.string().min(1).max(160).regex(HEAVY_KEY_PATTERN),
    maxWaitMs: z.number().int().min(1_000).max(MAX_REMOTE_HEAVY_MAX_WAIT_MS),
  })
  .strict()

export type HeavyJobPayload = z.infer<typeof heavyJobPayloadSchema>

export const daemonCommandResultSchema = z
  .object({
    exitCode: z.number().int().min(0).max(255).nullable(),
    busy: z.boolean(),
    outputTail: z.string().max(MAX_DAEMON_OUTPUT_TAIL_CHARS).nullable(),
    worktreeRemoved: z.boolean().nullable(),
    error: z.string().max(1_000).nullable(),
    delegation: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict()

export type DaemonCommandResult = z.infer<typeof daemonCommandResultSchema>

const daemonCommandBaseSchema = z.object({
  object: z.literal('daemon-command'),
  id: z.string(),
  machineId: z.string(),
  machineLabel: z.string().nullable(),
  status: daemonCommandStatusSchema,
  requestedByExecutionId: z.string().nullable(),
  createdAt: z.number().int().nonnegative(),
  acknowledgedAt: z.number().int().nonnegative().nullable(),
  startedAt: z.number().int().nonnegative().nullable(),
  finishedAt: z.number().int().nonnegative().nullable(),
  expiresAt: z.number().int().nonnegative(),
})

export const resumeDaemonCommandSchema = daemonCommandBaseSchema.extend({
  kind: z.literal('resume'),
  executionId: z.string(),
  runId: z.string(),
})

export type ResumeDaemonCommand = z.infer<typeof resumeDaemonCommandSchema>

export const heavyJobDaemonCommandSchema = daemonCommandBaseSchema.extend({
  kind: z.literal('heavy_job'),
  payload: heavyJobPayloadSchema,
  result: daemonCommandResultSchema.nullable(),
})

export type HeavyJobDaemonCommand = z.infer<typeof heavyJobDaemonCommandSchema>

export const delegateStartDaemonCommandSchema = daemonCommandBaseSchema.extend({
  kind: z.literal('delegate_start'),
  executionId: z.string(),
  runId: z.string().nullable(),
  payload: delegateStartPayloadSchema,
  result: daemonCommandResultSchema.nullable(),
})

export type DelegateStartDaemonCommand = z.infer<
  typeof delegateStartDaemonCommandSchema
>

export const cancelDaemonCommandSchema = daemonCommandBaseSchema.extend({
  kind: z.literal('cancel'),
  executionId: z.string(),
  runId: z.string().nullable(),
  payload: cancelCommandPayloadSchema,
  result: daemonCommandResultSchema.nullable(),
})

export type CancelDaemonCommand = z.infer<typeof cancelDaemonCommandSchema>

export const daemonCommandSchema = z.discriminatedUnion('kind', [
  resumeDaemonCommandSchema,
  heavyJobDaemonCommandSchema,
  delegateStartDaemonCommandSchema,
  cancelDaemonCommandSchema,
])

export type DaemonCommand = z.infer<typeof daemonCommandSchema>

export const cancelExecutionInputSchema = z
  .object({
    reason: z.string().max(1_000).optional(),
  })
  .strict()

export type CancelExecutionInput = z.input<typeof cancelExecutionInputSchema>

export const cancelExecutionResultSchema = z
  .object({
    executionId: z.string(),
    status: z.string(),
    alreadyEnded: z.boolean(),
    cancelledCommands: z.number().int().nonnegative(),
    cancelCommand: cancelDaemonCommandSchema.nullable(),
    ownerMachineId: z.string().nullable(),
    action: z.enum([
      'cancelled_pending',
      'cancelled_and_signaled',
      'cancelled_unowned',
      'already_ended',
    ]),
  })
  .strict()

export type CancelExecutionResult = z.infer<typeof cancelExecutionResultSchema>

/**
 * Start a fresh attempt at an ended worker's Brief, on the machine and folder
 * its first start used. Model, harness and effort default to the old attempt's;
 * a new model drops the old effort unless one is given.
 */
export const relaunchExecutionInputSchema = z
  .object({
    actorUserId: z.string().trim().min(1).max(200),
    harness: z.string().trim().min(1).max(100).optional(),
    model: z.string().trim().min(1).max(200).optional(),
    effort: z.string().trim().min(1).max(50).optional(),
  })
  .strict()

export type RelaunchExecutionInput = z.input<
  typeof relaunchExecutionInputSchema
>

export const relaunchExecutionResultSchema = z
  .object({
    executionId: z.string(),
    previousExecutionId: z.string(),
    commandId: z.string(),
    machineLabel: z.string(),
    harness: z.string().nullable(),
    model: z.string().nullable(),
  })
  .strict()

export type RelaunchExecutionResult = z.infer<
  typeof relaunchExecutionResultSchema
>

export const daemonCommandListSchema = z.object({
  object: z.literal('list'),
  data: z.array(daemonCommandSchema),
  has_more: z.boolean(),
  total_count: z.number().int().nonnegative().nullable().optional(),
  url: z.string().optional(),
})

export type DaemonCommandList = z.infer<typeof daemonCommandListSchema>

export const ackDaemonCommandSchema = z
  .object({
    machineId: z.string().trim().min(1).max(160).optional(),
  })
  .strict()

export type AckDaemonCommandInput = z.infer<typeof ackDaemonCommandSchema>

export const ackDaemonCommandResponseSchema = z.object({
  acknowledged: z.literal(true),
  command: daemonCommandSchema,
})

export type AckDaemonCommandResponse = z.infer<
  typeof ackDaemonCommandResponseSchema
>

export const DAEMON_COMMAND_REPORTABLE_STATUSES = [
  'running',
  'succeeded',
  'failed',
  'busy',
  'cancelled',
] as const

export const reportDaemonCommandResultSchema = z
  .object({
    machineId: z.string().trim().min(1).max(160).optional(),
    status: z.enum(DAEMON_COMMAND_REPORTABLE_STATUSES),
    exitCode: z.number().int().min(0).max(255).nullable().optional(),
    busy: z.boolean().optional(),
    outputTail: z.string().max(MAX_DAEMON_OUTPUT_TAIL_CHARS).nullable().optional(),
    worktreeRemoved: z.boolean().nullable().optional(),
    error: z.string().trim().max(1_000).nullable().optional(),
    delegation: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.status === 'succeeded' &&
      value.exitCode !== undefined &&
      value.exitCode !== null &&
      value.exitCode !== 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['exitCode'],
        message: 'Succeeded commands must have exitCode 0.',
      })
    }
    if (
      value.status === 'running' &&
      value.exitCode !== undefined &&
      value.exitCode !== null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['exitCode'],
        message: 'Running status reports cannot set exitCode.',
      })
    }
  })

export type ReportDaemonCommandResultInput = z.infer<
  typeof reportDaemonCommandResultSchema
>

/**
 * Builds the exact argument vector passed to `pnpm` (without a shell) for an
 * allowlisted remote heavy job payload.
 */
export function buildRemoteHeavyPnpmArgs(payload: HeavyJobPayload): string[] {
  const args = payload.workspaceFilter
    ? ['--filter', payload.workspaceFilter, payload.script]
    : ['run', payload.script]
  if (payload.script === 'test' && payload.targets.length > 0) {
    args.push('--', ...payload.targets)
  }
  return args
}
