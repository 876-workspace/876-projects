import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { z } from 'zod'
import {
  projectRuntimeGuidance,
  runtimeGuidanceBoundarySchema,
  runtimeGuidanceSnapshotSchema,
  type RuntimeGuidanceBoundary,
  type RuntimeGuidanceSnapshot,
} from '@876/projects/guidance'
import { observerHealthSchema } from '@876/projects/runtime/display-state'
import {
  callerExecutionId,
  callerIdentityError,
  effectiveAuthorityRole,
  requireReadCapability,
} from './authorization'
import type { Config } from './config'
import { toolError, toolSuccess } from './format'
import { COMPLETION_AUDIT, RUNTIME_INVARIANT } from './tracking-reminders'

// A client/credential boundary is also a cache boundary. Never share delegated state.
const caches = new WeakMap<
  ProjectsOperatorClient,
  Map<string, RuntimeGuidanceSnapshot>
>()
export function invalidateRuntimeGuidance(client: ProjectsOperatorClient) {
  caches.delete(client)
}

export async function readRuntimeGuidance(
  client: ProjectsOperatorClient,
  config: Config,
  executionId: string,
  boundary: RuntimeGuidanceBoundary = 'tool'
) {
  const caller = config.principal?.grant.executionId ?? callerExecutionId()
  if (
    effectiveAuthorityRole(config) !== 'orchestrator' &&
    executionId !== caller
  )
    return {
      error: {
        code: 'auth/forbidden-capability',
        message: 'Runtime Guidance is scoped to the caller Execution.',
      },
      data: null,
    }
  const denied = requireReadCapability(config, 'execution.self.read', {
    executionId,
  })
  if (denied)
    return {
      error: {
        code: 'auth/forbidden-capability',
        message: 'Runtime Guidance requires execution read authority.',
      },
      data: null,
    }
  const key = `${config.apiUrl}:${config.organizationId}:${caller}:${executionId}`
  const cache = caches.get(client) ?? new Map<string, RuntimeGuidanceSnapshot>()
  caches.set(client, cache)
  const cached = cache.get(key)
  const now = Math.floor(Date.now() / 1000)
  if (
    boundary === 'tool' &&
    cached &&
    now >= cached.generatedAt &&
    now - cached.generatedAt < (cached.obligations.length ? 2 : 8) &&
    (cached.presence.expiresAt === null || cached.presence.expiresAt >= now)
  )
    return { data: cached, error: null }
  const options = { signal: AbortSignal.timeout(3000) }
  const execution = await client.delivery.executions.retrieve(
    config.organizationId,
    executionId,
    options
  )
  if (execution.error) return execution
  const [context, session, observerStatus] = await Promise.all([
    client.delivery.runs.compactContext(
      config.organizationId,
      execution.data.runId,
      options
    ),
    execution.data.harnessSessionId
      ? client.delivery.sessions.retrieve(
          config.organizationId,
          execution.data.harnessSessionId,
          options
        )
      : null,
    // Best effort: observer ownership silences lease obligations, but a
    // failed runtime read must fall back to legacy guidance, never fail
    // the snapshot (P8).
    client.runtime.observer(config.organizationId, executionId, options).then(
      (result) => result,
      () => null
    ),
  ])
  if (context.error) return context
  if (session?.error) return session
  const observerHealth = observerHealthSchema.safeParse(
    observerStatus?.data?.observer?.health ?? null
  )
  const runtime =
    observerStatus?.data?.observer &&
    observerStatus.data.observer.stoppedAt == null &&
    observerStatus.data.bindingGeneration != null
      ? {
          observerOwned: true as const,
          observerHealth: observerHealth.success ? observerHealth.data : null,
        }
      : session?.data?.metadata?.runtimeObservationMode === 'legacy'
        ? { observerOwned: false, observerHealth: null }
        : undefined
  const data = projectRuntimeGuidance(
    execution.data,
    context.data,
    session?.data ?? null,
    boundary,
    now,
    runtime
  )
  if (cache.size >= 100) cache.delete(cache.keys().next().value!)
  cache.set(
    key,
    boundary === 'tool'
      ? data
      : projectRuntimeGuidance(
          execution.data,
          context.data,
          session?.data ?? null,
          'tool',
          now,
          runtime
        )
  )
  return { data, error: null }
}

export function runtimeGuidanceText(
  snapshot: RuntimeGuidanceSnapshot,
  boundary: RuntimeGuidanceBoundary,
  reservedWords = 0
) {
  const lines = [RUNTIME_INVARIANT]
  if (['startup', 'resume', 'compact'].includes(boundary)) {
    const a = snapshot.assignment
    lines.push(
      `876 Projects context restored\nProject: ${a.projectId ?? 'unknown'} · Issue: ${a.issueId}\nRun: ${a.runId} · Execution: ${a.executionId} · HarnessSession: ${a.harnessSessionId}\nHarness/model/reasoning: ${snapshot.identity.harness}/${snapshot.identity.model}/${snapshot.identity.reasoning}\nStage: ${snapshot.run.status} · Step: ${snapshot.run.currentStep ?? 'none'}\nTasks: ${snapshot.tasks.completed}/${snapshot.tasks.total} complete · ${snapshot.tasks.inProgress} in progress · ${snapshot.tasks.blocked} blocked\nPresence: ${snapshot.presence.state} · observed: ${snapshot.presence.leaseObservedAt}\nBranch: ${snapshot.development.branch ?? 'unknown'} · PR: ${snapshot.development.pr ?? 'none'}\nVerification: ${snapshot.verification.pending} pending · ${snapshot.verification.failed} failed`
    )
  }
  const budget = (boundary === 'tool' ? 140 : 400) - reservedWords
  for (const item of snapshot.obligations) {
    const line = `${item.code}: ${item.message}`
    if ([...lines, line].join(' ').split(/\s+/).length <= budget)
      lines.push(line)
  }
  if (boundary === 'stop' || boundary === 'handoff')
    lines.push(COMPLETION_AUDIT)
  return lines.join('\n')
}

export function registerRuntimeGuidanceTool(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'execution_runtime_guidance',
    {
      description:
        'Read execution-aware Runtime Guidance at tool, startup, resume, compact, verification or handoff boundaries. Never renews leases, updates Tasks or advances work. Delegated callers may read only their own Execution.',
      inputSchema: z.object({
        executionId: z
          .string()
          .optional()
          .describe(
            'Target Execution; defaults to the authenticated caller. Workers cannot select another Execution.'
          ),
        boundary: runtimeGuidanceBoundarySchema
          .default('tool')
          .describe(
            'Read-only lifecycle boundary; recovery and handoff force a fresh snapshot.'
          ),
      }),
      outputSchema: runtimeGuidanceSnapshotSchema,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      const target =
        input.executionId ??
        config.principal?.grant.executionId ??
        callerExecutionId()
      if (!target) return callerIdentityError()
      const result = await readRuntimeGuidance(
        client,
        config,
        target,
        input.boundary
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        runtimeGuidanceText(result.data, input.boundary),
        result.data
      )
    }
  )
}
