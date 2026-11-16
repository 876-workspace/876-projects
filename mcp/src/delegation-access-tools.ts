import { z } from 'zod'
import {
  agentCapabilitySchema,
  type AgentCapability,
} from '@876/projects/agent-authority'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import {
  effectiveCallerExecutionId,
  callerIdentityError,
} from './authorization.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

export function registerDelegationAccessTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const write = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  }
  const read = { ...write, readOnlyHint: true, idempotentHint: true }
  const capability = agentCapabilitySchema.describe(
    'Specific capability requested within the existing scope.'
  )
  server.registerTool(
    'access_request.create',
    {
      description:
        'Ask the parent for an issue operation or capability within your existing scope; keep working while the request is pending.',
      inputSchema: z.object({
        issueId: z.string().min(1).describe('Issue ID or identifier.'),
        capability,
        reason: z
          .string()
          .min(1)
          .max(1000)
          .describe('Why the access is needed.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: write,
    },
    withToolErrorBoundary(
      async (args: {
        issueId: string
        capability: AgentCapability
        reason: string
      }) => {
        const execution = effectiveCallerExecutionId(config)
        if (!execution) return callerIdentityError()
        const result = await client.delivery.delegation.requestAccess(
          config.organizationId,
          execution,
          args
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Access request submitted.', { request: result.data })
      }
    )
  )
  server.registerTool(
    'access_request.get',
    {
      description:
        'Read the status of your own or your direct child’s access request.',
      inputSchema: z.object({
        requestId: z.string().min(1).describe('Access request ID.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: read,
    },
    withToolErrorBoundary(async ({ requestId }: { requestId: string }) => {
      const result = await client.delivery.delegation.getAccessRequest(
        config.organizationId,
        requestId
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Access request.', { request: result.data })
    })
  )
  server.registerTool(
    'access_request.grant',
    {
      description:
        'Approve or deny a direct child’s access request within your own scope.',
      inputSchema: z.object({
        requestId: z.string().min(1).describe('Access request ID.'),
        approve: z.boolean().describe('Whether to grant the requested access.'),
        parentExecutionId: z
          .string()
          .min(1)
          .optional()
          .describe('Recorded parent, for an authorized administrator.'),
        reason: z
          .string()
          .max(1000)
          .optional()
          .describe('Optional decision explanation.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: write,
    },
    withToolErrorBoundary(
      async ({
        requestId,
        approve,
        reason,
        parentExecutionId: requestedParent,
      }: {
        requestId: string
        approve: boolean
        parentExecutionId?: string
        reason?: string
      }) => {
        const caller = effectiveCallerExecutionId(config)
        if (config.principal && requestedParent && requestedParent !== caller)
          return toolError({
            code: 'auth/forbidden-capability',
            message:
              'A delegated caller may only decide requests for its own children.',
          })
        let parentExecutionId = requestedParent ?? caller
        if (!parentExecutionId) {
          const request = await client.delivery.delegation.getAccessRequest(
            config.organizationId,
            requestId
          )
          if (request.error) return toolError(request.error)
          parentExecutionId = request.data.parentExecutionId
        }
        const result = await client.delivery.delegation.decideAccessRequest(
          config.organizationId,
          requestId,
          { parentExecutionId, approve, reason }
        )
        return result.error
          ? toolError(result.error)
          : toolSuccess('Access request decided.', { request: result.data })
      }
    )
  )
}
