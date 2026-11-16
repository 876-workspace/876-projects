import type { McpServer } from '@modelcontextprotocol/server'

import type { AgentFeatures } from '@876/projects/agent-configuration'
import type { Config } from '../config.js'
import type { OperationRegistry } from '../operations/index.js'
import { registerContextTool } from './context.js'
import { registerDescribeTool } from './describe.js'
import { registerReadTool } from './read.js'
import { registerSessionTool } from './session.js'
import type { GatewayDeps } from './tool-definition.js'
import { registerWorkflowTool } from './workflow.js'
import { registerWriteTool } from './write.js'

/**
 * Register the gateway tools on the raw server (not the wrapped chain: the
 * operations they dispatch to are already wrapped).
 */
export function registerGatewayTools(
  server: McpServer,
  registry: OperationRegistry,
  config: Config,
  getFeatures: () => AgentFeatures
) {
  const deps: GatewayDeps = { registry, config, getFeatures }
  registerReadTool(server, deps)
  registerWriteTool(server, deps)
  registerDescribeTool(server, deps)
  registerContextTool(server, deps)
  registerWorkflowTool(server, deps)
  registerSessionTool(server, deps)
}
