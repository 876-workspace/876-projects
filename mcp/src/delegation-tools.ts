import { z } from 'zod'
import { fileURLToPath } from 'node:url'
import {
  commandAgentDelegate,
  commandAgentDispatch,
  hostEnvironmentFromProcess,
} from '@876/agent-runtime'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import {
  callerIdentityError,
  effectiveCallerExecutionId,
} from './authorization.js'
import { getRequestSession } from './agent-session-tools.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

const annotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}
const text = (description: string) => z.string().min(1).describe(description)

export function registerDelegationTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'agent_routing_get',
    {
      description:
        'Read the organization harness order and the models resolved from active catalog bindings.',
      inputSchema: z.object({}),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true, idempotentHint: true },
    },
    withToolErrorBoundary(async () => {
      const result = await client.agentConfiguration.routing(
        config.organizationId
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Agent routing policy.', { routing: result.data })
    })
  )
  server.registerTool(
    'agent_routing_config',
    {
      description:
        'Set the organization harness preference order and model keys for automatic delegation.',
      inputSchema: z.object({
        harnessOrder: z
          .array(z.string().min(1))
          .max(50)
          .default([])
          .describe('Preferred harness IDs, in order.'),
        modelsByHarness: z
          .record(z.string(), z.string().min(1))
          .default({})
          .describe(
            'Catalog model key or exposed identifier for each harness.'
          ),
        profilesByRole: z
          .record(
            z.string().min(1).max(100),
            z.array(z.string().min(1).max(100)).max(20)
          )
          .optional()
          .describe(
            'Ordered launch profile names per execution role (max 20 per role).'
          ),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (policy: {
        harnessOrder: string[]
        modelsByHarness: Record<string, string>
        profilesByRole?: Record<string, string[]>
      }) => {
        const result = await client.agentConfiguration.updateRouting(
          config.organizationId,
          policy
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Agent routing policy saved.', { policy: result.data })
      }
    )
  )
  server.registerTool(
    'route_health_list',
    {
      description:
        'List suspended model routes (quota, login, invalid model) with their reset times, and routes restored in the last 24 hours.',
      inputSchema: z.object({
        harness: z
          .string()
          .min(1)
          .optional()
          .describe('Optional harness filter.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true, idempotentHint: true },
    },
    withToolErrorBoundary(async ({ harness }: { harness?: string }) => {
      const result = await client.delivery.routeHealth.list(
        config.organizationId,
        { active: true, ...(harness ? { harness } : {}) }
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Route health.', {
            routes: result.data.data,
            totalCount: result.data.total_count ?? result.data.data.length,
          })
    })
  )
  server.registerTool(
    'dispatch_config',
    {
      description:
        'Configure the Run worker limit, model profile mappings and default escalation policy.',
      inputSchema: z.object({
        runId: text('Run ID.'),
        concurrency: z
          .number()
          .int()
          .min(1)
          .max(32)
          .optional()
          .describe('Maximum concurrent attempts.'),
        maxDelegationDepth: z
          .number()
          .int()
          .min(1)
          .max(4)
          .optional()
          .describe('Maximum delegation depth; defaults to 2.'),
        profiles: z
          .record(z.string(), z.string())
          .optional()
          .describe('Model aliases mapped to available model identifiers.'),
        policy: z
          .array(
            z.object({
              modelProfile: z
                .string()
                .nullable()
                .optional()
                .describe('Model profile alias.'),
              effort: z
                .string()
                .nullable()
                .optional()
                .describe('Reasoning effort.'),
            })
          )
          .min(1)
          .max(10)
          .optional()
          .describe('Default ordered attempt policy.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        runId: string
        concurrency?: number
        maxDelegationDepth?: number
        profiles?: Record<string, string>
        policy?: { modelProfile?: string | null; effort?: string | null }[]
      }) => {
        const parentExecutionId =
          effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parentExecutionId) return callerIdentityError()
        const { runId, ...settings } = args
        const result = await client.delivery.dispatch.configure(
          config.organizationId,
          runId,
          { ...settings, parentExecutionId }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Dispatch settings saved.', { settings: result.data })
      }
    )
  )
  server.registerTool(
    'dispatch_enqueue',
    {
      description:
        'Queue an existing task and Brief for a Run supervisor, with dependencies and an escalation policy.',
      inputSchema: z.object({
        runId: text('Run ID.'),
        issueId: text('Issue assigned to the task.'),
        taskId: text('Task assigned to the caller.'),
        briefId: text('Brief in the Run.'),
        priority: z
          .number()
          .int()
          .default(0)
          .describe('Higher values run first.'),
        dependsOn: z
          .array(z.string())
          .default([])
          .describe('Dispatch item IDs that must complete first.'),
        harness: text('Harness key.'),
        role: z
          .enum([
            'implementer',
            'orchestrator',
            'reviewer',
            'researcher',
            'verifier',
            'planner',
          ])
          .default('implementer')
          .describe('Execution role.'),
        access: z
          .enum(['standard', 'trusted'])
          .default('standard')
          .describe('Runtime access mode.'),
        worktree: text('Worktree used by all attempts.'),
        timeoutMs: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Maximum attempt duration in milliseconds.'),
        policy: z
          .array(
            z.object({
              modelProfile: z
                .string()
                .nullable()
                .optional()
                .describe('Configured model profile alias.'),
              effort: z
                .string()
                .nullable()
                .optional()
                .describe('Reasoning effort for this attempt.'),
            })
          )
          .min(1)
          .max(10)
          .optional()
          .describe('Attempt policy; defaults to the Run policy.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        runId: string
        issueId: string
        taskId: string
        briefId: string
        priority: number
        dependsOn: string[]
        harness: string
        role:
          | 'implementer'
          | 'orchestrator'
          | 'reviewer'
          | 'researcher'
          | 'verifier'
          | 'planner'
        access: 'standard' | 'trusted'
        worktree: string
        timeoutMs?: number
        policy?: { modelProfile?: string | null; effort?: string | null }[]
      }) => {
        const parentExecutionId =
          effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parentExecutionId) return callerIdentityError()
        const result = await client.delivery.dispatch.enqueue(
          config.organizationId,
          args.runId,
          {
            parentExecutionId,
            issueId: args.issueId,
            taskId: args.taskId,
            briefId: args.briefId,
            priority: args.priority,
            dependsOn: args.dependsOn,
            spec: {
              harness: args.harness,
              role: args.role,
              access: args.access,
              worktree: args.worktree,
              timeoutMs: args.timeoutMs,
            },
            policy: args.policy,
          }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Dispatch item queued.', { item: result.data })
      }
    )
  )
  server.registerTool(
    'dispatch_list',
    {
      description:
        'Read the Run dispatch queue and its durable attempt history for the calling orchestrator.',
      inputSchema: z.object({ runId: text('Run ID.') }),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true, idempotentHint: true },
    },
    withToolErrorBoundary(async ({ runId }: { runId: string }) => {
      const parentExecutionId =
        effectiveCallerExecutionId(config) ?? getRequestSession()
      if (!parentExecutionId) return callerIdentityError()
      const result = await client.delivery.dispatch.list(
        config.organizationId,
        runId,
        parentExecutionId
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Run dispatch queue.', { items: result.data })
    })
  )
  server.registerTool(
    'dispatch_retry',
    {
      description:
        'Requeue a blocked item after addressing its blocker; append retry profiles when its policy is exhausted.',
      inputSchema: z.object({
        runId: text('Run ID.'),
        itemId: text('Blocked dispatch item ID.'),
        additionalPolicy: z
          .array(
            z.object({
              modelProfile: z.string().nullable().optional(),
              effort: z.string().nullable().optional(),
            })
          )
          .max(10)
          .default([])
          .describe('Additional ordered retry profiles.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        runId: string
        itemId: string
        additionalPolicy: {
          modelProfile?: string | null
          effort?: string | null
        }[]
      }) => {
        const parentExecutionId =
          effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parentExecutionId) return callerIdentityError()
        const result = await client.delivery.dispatch.retry(
          config.organizationId,
          args.runId,
          args.itemId,
          { parentExecutionId, additionalPolicy: args.additionalPolicy }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Blocked item requeued.', { item: result.data })
      }
    )
  )
  server.registerTool(
    'dispatch_start',
    {
      description:
        'Start a detached Run supervisor using configured model aliases; it continues scheduling without further turns.',
      inputSchema: z.object({
        runId: text('Run ID.'),
        profiles: z
          .record(z.string(), z.string())
          .default({})
          .describe(
            'Map model profile aliases to available model identifiers.'
          ),
        concurrency: z
          .number()
          .int()
          .min(1)
          .max(32)
          .optional()
          .describe('Run worker limit; omit to keep the configured value.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        runId: string
        profiles: Record<string, string>
        concurrency?: number
      }) => {
        const parent = effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parent) return callerIdentityError()
        const flags = [
          '--json',
          '--run',
          args.runId,
          '--parent-execution',
          parent,
        ]
        if (args.concurrency !== undefined)
          flags.push('--concurrency', String(args.concurrency))
        for (const [alias, model] of Object.entries(args.profiles))
          flags.push('--profile', `${alias}=${model}`)
        const messages: string[] = []
        const code = await commandAgentDispatch(
          hostEnvironmentFromProcess(),
          { log: (message) => messages.push(message) },
          flags,
          fileURLToPath(import.meta.resolve('@876/agent-runtime/cli'))
        )
        return code === 0
          ? toolSuccess('Dispatch supervisor started.', { runId: args.runId })
          : toolError({
              code: 'projects/invalid-request',
              message:
                messages.at(-1) ?? 'Dispatch supervisor failed to start.',
            })
      }
    )
  )
  server.registerTool(
    'worker_delegate',
    {
      description:
        'Prepare a child, start its detached Projects supervisor, and return when the worker connects.',
      inputSchema: z.object({
        runId: text('Run ID; defaults to the caller Run.').optional(),
        taskId: text('Task assigned to the caller.'),
        briefId: text('Brief in the same Run.'),
        issueId: text('Issue assigned to the task.'),
        harness: text('Requested harness key.'),
        model: text('Requested model identifier.').optional(),
        effort: text('Requested reasoning effort.').optional(),
        role: z
          .enum([
            'implementer',
            'orchestrator',
            'reviewer',
            'researcher',
            'verifier',
            'planner',
          ])
          .default('implementer')
          .describe('Execution role.'),
        access: z
          .enum(['standard', 'trusted'])
          .default('standard')
          .describe('Requested runtime access mode.'),
        cwd: text('Worker checkout path.').optional(),
        timeoutMs: z
          .number()
          .positive()
          .optional()
          .describe('Maximum worker duration in milliseconds.'),
        startupTimeoutMs: z
          .number()
          .positive()
          .optional()
          .describe('Connection timeout in milliseconds.'),
        capabilities: z
          .array(z.string())
          .optional()
          .describe('Optional narrowed capability set.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        runId?: string
        taskId: string
        briefId: string
        issueId: string
        harness: string
        model?: string
        effort?: string
        role: string
        access: string
        cwd?: string
        timeoutMs?: number
        startupTimeoutMs?: number
        capabilities?: string[]
      }) => {
        const parent = effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parent) return callerIdentityError()
        let runId = args.runId ?? config.principal?.grant.runId
        if (!runId) {
          const execution = await client.delivery.executions.retrieve(
            config.organizationId,
            parent
          )
          if (execution.error) return toolError(execution.error)
          runId = execution.data.runId
        }
        const flags = [
          '--json',
          '--run',
          runId,
          '--parent-execution',
          parent,
          '--issue',
          args.issueId,
          '--task',
          args.taskId,
          '--brief',
          args.briefId,
          '--harness',
          args.harness,
          '--role',
          args.role,
          '--access',
          args.access,
        ]
        for (const [flag, value] of [
          ['--model', args.model],
          ['--effort', args.effort],
          ['--cwd', args.cwd],
          ['--timeout', args.timeoutMs],
          ['--startup-timeout', args.startupTimeoutMs],
        ] as const)
          if (value !== undefined) flags.push(flag, String(value))
        for (const capability of args.capabilities ?? [])
          flags.push('--capability', capability)
        const messages: string[] = []
        const code = await commandAgentDelegate(
          hostEnvironmentFromProcess(),
          { log: (message) => messages.push(message) },
          flags,
          fileURLToPath(import.meta.resolve('@876/agent-runtime/cli'))
        )
        let result: Record<string, unknown>
        try {
          result = JSON.parse(messages.at(-1) ?? '{}') as Record<
            string,
            unknown
          >
        } catch {
          result = { error: messages.at(-1) ?? 'Worker delegation failed.' }
        }
        if (code !== 0)
          return toolError({
            code:
              typeof result.code === 'string'
                ? result.code
                : 'projects/invalid-request',
            message:
              typeof result.error === 'string'
                ? result.error
                : 'Worker delegation failed.',
            details: result.executionId
              ? { executionId: result.executionId }
              : undefined,
          })
        return toolSuccess('Worker connected.', {
          executionId: result.executionId,
          taskId: args.taskId,
          briefId: args.briefId,
          harness: args.harness,
          model: args.model ?? null,
          status: result.status,
        })
      }
    )
  )
  server.registerTool(
    'delegation_prepare',
    {
      description:
        'Prepare a scoped child execution and return a short-lived claim for its runtime to exchange.',
      inputSchema: z.object({
        runId: text('Run ID; defaults to the caller Run.').optional(),
        taskId: text('Task assigned to the caller.'),
        briefId: text('Brief in the same Run.'),
        issueId: text('Issue assigned to the task.'),
        sourceRef: text('Stable idempotency reference.'),
        harness: text('Requested harness key.'),
        role: z
          .enum([
            'implementer',
            'orchestrator',
            'reviewer',
            'researcher',
            'verifier',
            'planner',
          ])
          .default('implementer')
          .describe('Execution role.'),
        model: text('Requested model identifier.').optional(),
        effort: text('Requested reasoning effort.').optional(),
        access: z
          .enum(['standard', 'trusted'])
          .default('standard')
          .describe('Requested runtime access mode.'),
        hostSupportsMcp: z
          .boolean()
          .describe(
            'Whether the selected host can deliver Projects credentials.'
          ),
        capabilities: z
          .array(z.string())
          .optional()
          .describe('Optional narrowed capability set.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        runId?: string
        taskId: string
        briefId: string
        issueId: string
        sourceRef: string
        harness: string
        role:
          | 'implementer'
          | 'orchestrator'
          | 'reviewer'
          | 'researcher'
          | 'verifier'
          | 'planner'
        model?: string
        effort?: string
        access: 'standard' | 'trusted'
        hostSupportsMcp: boolean
        capabilities?: string[]
      }) => {
        const parentExecutionId =
          effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parentExecutionId) return callerIdentityError()
        let runId = args.runId ?? config.principal?.grant.runId
        if (!runId) {
          const parent = await client.delivery.executions.retrieve(
            config.organizationId,
            parentExecutionId
          )
          if (parent.error) return toolError(parent.error)
          runId = parent.data.runId
        }
        const { runId: _runId, ...input } = args
        void _runId
        const result = await client.delivery.delegation.prepare(
          config.organizationId,
          runId,
          { ...input, parentExecutionId }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess(
              'Delegation prepared. Deliver the claim to the selected worker runtime.',
              { assignment: result.data }
            )
      }
    )
  )
  server.registerTool(
    'delegation_bind',
    {
      description:
        'Bind a prepared child execution to its owning runtime; repeated identical bindings are safe.',
      inputSchema: z.object({
        executionId: text('Prepared child execution ID.'),
        provider: text('Runtime provider.'),
        authority: z.enum(['projects', 'external']).describe('Runtime owner.'),
        taskRef: text('Provider task reference.').optional(),
        threadRef: text('Provider thread reference.').optional(),
        runRef: text('Provider run reference.').optional(),
        nodeRef: text('Provider node reference.').optional(),
        harness: text('Resolved harness.').optional(),
        model: text('Resolved model.').optional(),
        reasoningEffort: text('Resolved effort.').optional(),
        accessMode: z
          .enum(['standard', 'trusted'])
          .optional()
          .describe('Resolved access mode.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        executionId: string
        provider: string
        authority: 'projects' | 'external'
        taskRef?: string
        threadRef?: string
        runRef?: string
        nodeRef?: string
        harness?: string
        model?: string
        reasoningEffort?: string
        accessMode?: 'standard' | 'trusted'
      }) => {
        const parentExecutionId =
          effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parentExecutionId) return callerIdentityError()
        const { executionId, ...binding } = args
        const result = await client.delivery.delegation.bind(
          config.organizationId,
          executionId,
          { ...binding, parentExecutionId }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Runtime bound.', { binding: result.data })
      }
    )
  )
  server.registerTool(
    'delegation_runtime_update',
    {
      description:
        'Record an external runtime observation without overriding a worker final report.',
      inputSchema: z.object({
        executionId: text('Prepared child execution ID.'),
        status: z
          .enum(['running', 'completed', 'failed', 'canceled'])
          .describe('Observed runtime status.'),
        exitCode: z
          .number()
          .int()
          .optional()
          .describe('Observed process exit code.'),
        terminationReason: text('Observed termination reason.').optional(),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(
      async (args: {
        executionId: string
        status: 'running' | 'completed' | 'failed' | 'canceled'
        exitCode?: number
        terminationReason?: string
      }) => {
        const parentExecutionId =
          effectiveCallerExecutionId(config) ?? getRequestSession()
        if (!parentExecutionId) return callerIdentityError()
        const { executionId, ...update } = args
        const result = await client.delivery.delegation.runtimeUpdate(
          config.organizationId,
          executionId,
          { ...update, parentExecutionId }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Runtime observation recorded.', {
              observation: result.data,
            })
      }
    )
  )
}
