import type { McpServer, ServerContext } from '@modelcontextprotocol/server'

import type { AgentFeatures } from '@876/projects/agent-configuration'
import {
  MCP_ACTIVITY_INTERVAL_MS,
  adoptSessionForRequest,
  getRequestSession,
  isSessionEnded,
  lastSessionActivity,
  noteSessionActivity,
  withSessionActivity,
} from '../agent-session-tools.js'
import type { Config } from '../config.js'
import type { OperationRegistry } from '../operations/index.js'
import {
  guardToolCall,
  mcpToolSignal,
  type ToolCall,
} from '../request-guard.js'
import { withLiveWorkSession } from '../work-session.js'
import { registerContextTool } from './context.js'
import { registerDescribeTool } from './describe.js'
import { registerReadTool } from './read.js'
import { registerSessionTool } from './session.js'
import type { GatewayDeps } from './tool-definition.js'
import { registerWorkflowTool } from './workflow.js'
import { registerWriteTool } from './write.js'

/** What the guard needs to know of a call: its kind, workflow and size. */
function toolCallOf(tool: string, args: unknown, apiUrl: string): ToolCall {
  const fields = (args ?? {}) as { name?: unknown; items?: unknown }
  return {
    tool,
    apiUrl,
    ...(tool === 'projects_workflow' && typeof fields.name === 'string'
      ? { operation: fields.name }
      : {}),
    ...(tool === 'projects_write' && Array.isArray(fields.items)
      ? { items: fields.items.length }
      : {}),
  }
}

function withGatewaySession(server: McpServer, deps: GatewayDeps): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool') {
        return Reflect.get(target, property, receiver)
      }
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: unknown,
        handler: (args: unknown, extra: ServerContext) => Promise<unknown>
      ) =>
        register(name, definition, (args: unknown, extra: ServerContext) =>
          guardToolCall(
            toolCallOf(name, args, deps.config.apiUrl),
            () =>
              withLiveWorkSession(
                extra,
                async () => {
                  const signal = mcpToolSignal()
                  signal?.throwIfAborted()
                  const adoptedId =
                    deps.config.principal?.grant.executionId ??
                    (await adoptSessionForRequest(deps.config.organizationId))
                  const runWithScope = async () => {
                    signal?.throwIfAborted()
                    const trackedId = getRequestSession()
                    const beforeAt = trackedId
                      ? lastSessionActivity(trackedId)
                      : undefined
                    const result = await handler(args, extra)
                    signal?.throwIfAborted()
                    const isError = Boolean(
                      result &&
                      typeof result === 'object' &&
                      'isError' in result &&
                      (result as { isError?: unknown }).isError
                    )
                    const activeId = getRequestSession()
                    if (
                      !isError &&
                      activeId &&
                      !isSessionEnded(activeId) &&
                      deps.touchActivity &&
                      lastSessionActivity(activeId) === beforeAt &&
                      (beforeAt === undefined ||
                        Date.now() - beforeAt >= MCP_ACTIVITY_INTERVAL_MS)
                    ) {
                      const touched = await deps
                        .touchActivity(activeId)
                        .catch(() => false)
                      if (
                        touched &&
                        !signal?.aborted &&
                        !isSessionEnded(activeId)
                      )
                        noteSessionActivity(activeId)
                    }
                    return result
                  }
                  return adoptedId
                    ? await withSessionActivity(adoptedId, runWithScope)
                    : await runWithScope()
                },
                deps.config
              ),
            extra.mcpReq?.signal
          )
        )
    },
  })
}

/**
 * Register the gateway tools on the raw server (not the wrapped chain: the
 * operations they dispatch to are already wrapped).
 */
export function registerGatewayTools(
  server: McpServer,
  registry: OperationRegistry,
  config: Config,
  getFeatures: () => AgentFeatures,
  touchActivity?: GatewayDeps['touchActivity'],
  readQuota?: GatewayDeps['readQuota'],
  readFleetDigest?: GatewayDeps['readFleetDigest'],
  readFleetContext?: GatewayDeps['readFleetContext'],
  readOutsidePullRequests?: GatewayDeps['readOutsidePullRequests']
) {
  const deps: GatewayDeps = {
    registry,
    config,
    getFeatures,
    touchActivity,
    readQuota,
    readFleetDigest,
    readFleetContext,
    readOutsidePullRequests,
  }
  const gatewayServer = withGatewaySession(server, deps)
  registerReadTool(gatewayServer, deps)
  registerWriteTool(gatewayServer, deps)
  registerDescribeTool(gatewayServer, deps)
  registerContextTool(gatewayServer, deps)
  registerWorkflowTool(gatewayServer, deps)
  registerSessionTool(gatewayServer, deps)
}
