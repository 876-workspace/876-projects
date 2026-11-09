import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

const annotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}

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
    'runtime_capabilities_get',
    {
      description:
        'Show which runtime features this 876 Projects edition offers: session transcript upload, remote continue and cloud runners.',
      inputSchema: z.object({}),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true, idempotentHint: true },
    },
    withToolErrorBoundary(async () => {
      const result = await client.delivery.runtimeCapabilities.retrieve(
        config.organizationId
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Runtime capabilities.', result.data)
    })
  )
}
