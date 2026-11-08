import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from '../config.js'
import type { withToolErrorBoundary } from '../format.js'

/** What a tool pack receives instead of importing MCP internals. */
export type McpToolPackContext = {
  client: ProjectsOperatorClient
  config: Config
  withToolErrorBoundary: typeof withToolErrorBoundary
}

/**
 * A named group of private tools a hosted distribution registers at build
 * time. Packs add tools only: they cannot change existing tool schemas,
 * permissions or authorization, which the server still enforces.
 */
export type McpToolPack = {
  /** Unique key; see `isExtensionModuleKey`. */
  id: string
  register(server: McpServer, context: McpToolPackContext): void
}

export type McpExtensions = {
  toolPacks: readonly McpToolPack[]
}
