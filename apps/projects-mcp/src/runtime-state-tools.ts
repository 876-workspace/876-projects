import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { observedExecutionLease } from '@876/projects/guidance'
import { presenceFailureCodeSchema } from '@876/projects/contracts'
import {
  computeExecutionDisplayState,
  executionDisplayStateDetailSchema,
} from '@876/projects/runtime/display-state'
import type { Config } from './config'
import {
  callerIdentityError,
  effectiveAuthorityRole,
  effectiveCallerExecutionId,
  requireReadCapability,
} from './authorization'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format'

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

const runtimeStateInputSchema = z.object({
  executionId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Execution to inspect. Defaults to the calling execution; non-orchestrators may only inspect their own.'
    ),
})

const presenceFailureSchema = z.object({
  code: presenceFailureCodeSchema,
  at: z.number(),
})

const runtimeStateOutputSchema = z.object({
  execution: z.object({
    id: z.string(),
    status: z.string(),
    role: z.string(),
    harnessKey: z.string().nullable(),
    runId: z.string(),
    harnessSessionId: z.string().nullable(),
  }),
  run: z.object({
    id: z.string(),
    status: z.string(),
  }),
  session: z
    .object({
      id: z.string(),
      status: z.string(),
      harnessKey: z.string().nullable(),
      lastSeenAt: z.number(),
    })
    .nullable(),
  lease: z.object({
    state: z.enum(['live', 'recent', 'offline']),
    observedAt: z.number().nullable(),
    expiresAt: z.number().nullable(),
  }),
  presenceFailure: presenceFailureSchema.nullable(),
  displayState: executionDisplayStateDetailSchema,
})

export async function handleExecutionRuntimeStateGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runtimeStateInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  // Self-scoped diagnostic: non-orchestrators may only inspect their own
  // execution; the target defaults to the authenticated caller.
  const role = effectiveAuthorityRole(config)
  const caller = effectiveCallerExecutionId(config)
  const target = parsed.data.executionId ?? caller
  if (target === null) return callerIdentityError()
  if (role !== 'orchestrator' && target !== caller)
    return toolError({
      code: 'auth/forbidden-capability',
      message:
        'Non-orchestrator roles may only inspect their own execution runtime state.',
    })
  const readAuthz = requireReadCapability(config, 'execution.self.read', {
    executionId: target,
  })
  if (readAuthz) return readAuthz

  const execution = await client.delivery.executions.retrieve(
    config.organizationId,
    target
  )
  if (execution.error !== null) return toolError(execution.error)
  const run = await client.delivery.runs.retrieve(
    config.organizationId,
    execution.data.runId
  )
  if (run.error !== null) return toolError(run.error)
  const session = execution.data.harnessSessionId
    ? await client.delivery.sessions.retrieve(
        config.organizationId,
        execution.data.harnessSessionId
      )
    : null
  if (session?.error) return toolError(session.error)

  const now = Math.floor(Date.now() / 1000)
  const lease = observedExecutionLease(
    execution.data,
    session?.data ?? null,
    now
  )
  const failure = presenceFailureSchema.safeParse(
    session?.data?.metadata?.presenceFailure
  )
  // Server-computed display state (P12); paused is milestone-level and
  // unknown to this execution-scoped read, verification recency stays
  // with the API projection.
  const displayState = computeExecutionDisplayState({
    now,
    executionStatus: execution.data.status,
    runStatus: run.data.status,
    blocked: run.data.status === 'blocked',
    paused: false,
    declaredWaitUntil: run.data.declaredWait?.expectedUntil ?? null,
    leaseLive: lease.state === 'live',
    leaseObservedAt: lease.leaseObservedAt,
    leaseExpiresAt: lease.expiresAt,
    lastActivityAt:
      session?.data?.lastSeenAt != null || lease.leaseObservedAt != null
        ? Math.max(
            session?.data?.lastSeenAt ?? 0,
            lease.leaseObservedAt ?? 0
          )
        : null,
    sessionActive: session?.data?.status === 'active',
    sessionExists: execution.data.harnessSessionId != null,
    presenceFailure: failure.success ? failure.data : null,
    runStartedAt: run.data.startedAt,
    verificationAt: null,
  })
  const payload = {
    execution: {
      id: execution.data.id,
      status: execution.data.status,
      role: execution.data.role,
      harnessKey: execution.data.harnessKey,
      runId: execution.data.runId,
      harnessSessionId: execution.data.harnessSessionId,
    },
    run: {
      id: run.data.id,
      status: run.data.status,
    },
    session: session?.data
      ? {
          id: session.data.id,
          status: session.data.status,
          harnessKey: session.data.harnessKey,
          lastSeenAt: session.data.lastSeenAt,
        }
      : null,
    lease: {
      state: lease.state,
      observedAt: lease.leaseObservedAt,
      expiresAt: lease.expiresAt,
    },
    presenceFailure: failure.success ? failure.data : null,
    displayState,
  }
  return toolSuccess(JSON.stringify(payload), payload)
}

export function registerRuntimeStateTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'execution_runtime_state_get',
    {
      description:
        "Read one execution's observed runtime state: lease, harness session freshness, and run status. Narrow diagnostic read; prefer it over delivery_live_scopes_list when only one execution matters.",
      annotations: read,
      inputSchema: runtimeStateInputSchema,
      outputSchema: runtimeStateOutputSchema,
    },
    withToolErrorBoundary((input) =>
      handleExecutionRuntimeStateGet(client, config, input)
    )
  )
}
