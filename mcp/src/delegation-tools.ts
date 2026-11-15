import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { formatFleet } from './fleet.js'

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
    'fleet_status',
    {
      description:
        'Read machines, capacity, pressure, active and queued heavy jobs, roles, drain state, learned limits and suspended routes. Pass a machine ID or label for facts and inventories.',
      inputSchema: z.object({
        machine: z
          .string()
          .min(1)
          .optional()
          .describe('Machine ID or label for details.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true, idempotentHint: true },
    },
    withToolErrorBoundary(async ({ machine }: { machine?: string }) => {
      const result = await client.delivery.fleet.retrieve(
        config.organizationId,
        { machine }
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess(formatFleet(result.data, !!machine), result.data)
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
