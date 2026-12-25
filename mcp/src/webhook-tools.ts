import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  createProjectsIntegrationClient,
  type ProjectsIntegrationClient,
} from '@876/projects/integration'

import { mcpClientIdentity } from './build-info.js'
import type { Config } from './config.js'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'
import { CREATES, DELETES, READS, UPDATES } from './record-annotations.js'
import { serviceCredential } from './service-credential.js'

/**
 * Webhook routes live under `/v1/integration` and accept only an integration
 * client token, which carries its own organization.
 */
async function withWebhooks(
  config: Config,
  run: (
    webhooks: ProjectsIntegrationClient['webhookEndpoints']
  ) => Promise<ToolResult>
): Promise<ToolResult> {
  if (!config.integrationToken)
    return toolError(
      'projects/not-configured',
      'Webhooks need an integration client with the webhooks:manage scope. Set PROJECTS_INTEGRATION_TOKEN to its <clientId>.<secret> token.'
    )
  return run(
    createProjectsIntegrationClient({
      baseUrl: config.apiUrl,
      credential: serviceCredential(config),
      token: config.integrationToken,
      client: mcpClientIdentity(),
    }).webhookEndpoints
  )
}

const endpoint = z.string().trim().min(1).describe('Webhook endpoint ID.')

// The API never returns a secret, and no result or error here carries one.
const fields = {
  url: z.string().trim().min(1).max(2000).describe('https URL to call.'),
  eventTypes: z
    .array(z.string().trim().min(1).max(120))
    .min(1)
    .max(50)
    .describe('Events to send, e.g. work-item.created, or * for all.'),
  secret: z
    .string()
    .min(16)
    .max(500)
    .describe(
      'Signing secret the receiver verifies with. The API never returns it; without one it makes one nobody can read.'
    ),
  enabled: z.boolean().describe('Whether events are delivered.'),
}

export const webhookCreateSchema = z.strictObject({
  url: fields.url,
  eventTypes: fields.eventTypes,
  secret: fields.secret.optional(),
  enabled: fields.enabled.optional(),
})
export const webhookUpdateSchema = z.strictObject({
  endpoint,
  url: fields.url.optional(),
  eventTypes: fields.eventTypes.optional(),
  secret: fields.secret.optional(),
  enabled: fields.enabled.optional(),
})
export const webhookDeliveryListSchema = z.strictObject({
  endpoint: endpoint.optional(),
  status: z
    .enum(['pending', 'delivered', 'failed'])
    .optional()
    .describe('Only deliveries in this state.'),
  limit: z.number().int().min(1).max(100).optional().describe('Page size.'),
})

export function registerWebhookTools(server: McpServer, config: Config) {
  server.registerTool(
    'webhook_endpoint.list',
    {
      description: 'List the webhook endpoints that receive project events.',
      inputSchema: z.strictObject({}),
      annotations: READS,
    },
    withToolErrorBoundary(async () =>
      withWebhooks(config, async (webhooks) => {
        const result = await webhooks.list()
        if (result.error) return toolError(result.error)
        const lines = result.data.data.map(
          (row) => `${row.id} ${row.enabled ? 'on' : 'off'} ${row.url}`
        )
        return toolSuccess(
          [`${lines.length} webhook endpoints`, ...lines].join('\n'),
          { endpoints: result.data.data }
        )
      })
    )
  )
  server.registerTool(
    'webhook_endpoint.get',
    {
      description:
        'Read one webhook endpoint with its events and failure count.',
      inputSchema: z.strictObject({ endpoint }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) =>
      withWebhooks(config, async (webhooks) => {
        const result = await webhooks.retrieve(args.endpoint)
        if (result.error) return toolError(result.error)
        return toolSuccess(`${result.data.id} ${result.data.url}`, {
          endpoint: result.data,
        })
      })
    )
  )
  server.registerTool(
    'webhook_endpoint.create',
    {
      description: 'Create a webhook endpoint that receives project events.',
      inputSchema: webhookCreateSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async (args) =>
      withWebhooks(config, async (webhooks) => {
        const result = await webhooks.create(args)
        if (result.error) return toolError(result.error)
        return toolSuccess(`${result.data.id} ${result.data.url}`, {
          endpoint: result.data,
        })
      })
    )
  )
  server.registerTool(
    'webhook_endpoint.update',
    {
      description:
        'Change the URL, events, secret or on state of a webhook endpoint.',
      inputSchema: webhookUpdateSchema,
      annotations: UPDATES,
    },
    withToolErrorBoundary(async ({ endpoint: id, ...input }) =>
      withWebhooks(config, async (webhooks) => {
        const result = await webhooks.update(id, input)
        if (result.error) return toolError(result.error)
        return toolSuccess(`${result.data.id} ${result.data.url}`, {
          endpoint: result.data,
        })
      })
    )
  )
  server.registerTool(
    'webhook_endpoint.delete',
    {
      description: 'Delete a webhook endpoint so it receives no more events.',
      inputSchema: z.strictObject({ endpoint }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) =>
      withWebhooks(config, async (webhooks) => {
        const result = await webhooks.remove(args.endpoint)
        if (result.error) return toolError(result.error)
        return toolSuccess(`${result.data.id} deleted`, {
          endpoint: result.data,
        })
      })
    )
  )
  server.registerTool(
    'webhook_delivery.list',
    {
      description: 'List webhook deliveries with their attempts and responses.',
      inputSchema: webhookDeliveryListSchema,
      annotations: READS,
    },
    withToolErrorBoundary(async (args) =>
      withWebhooks(config, async (webhooks) => {
        const result = await webhooks.listDeliveries({
          endpointId: args.endpoint,
          status: args.status,
          limit: args.limit,
        })
        if (result.error) return toolError(result.error)
        const lines = result.data.data.map(
          (row) =>
            `${row.id} ${row.status} attempt ${row.attempt} ${row.responseCode ?? row.errorCode ?? ''}`
        )
        return toolSuccess(
          [`${lines.length} deliveries`, ...lines].join('\n'),
          { deliveries: result.data.data, hasMore: result.data.has_more }
        )
      })
    )
  )
}
