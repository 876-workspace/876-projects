import type {
  CallToolResult,
  ServerContext,
  ToolAnnotations,
} from '@modelcontextprotocol/server'
import type { z } from 'zod'

import type { CatalogEntry } from './catalog.js'

/**
 * A tool handler as the registry stores it: the fully wrapped handler that the
 * MCP server would run for a direct call (forgiving input, authorization, card
 * delivery, live guidance, notices). Tools registered without an input schema
 * receive `undefined` as `args`.
 */
export type OperationHandler = (
  args: unknown,
  extra: ServerContext
) => Promise<CallToolResult>

export type Operation = {
  /** `<resource>.<action>`, e.g. `issue.update`; `delegate.start` for workflows. */
  id: string
  /** Id before the first '.', or 'workflow' for route `workflow`. */
  resource: string
  /** Id after the first '.'; the whole id (the workflow name) for route `workflow`. */
  action: string
  route: CatalogEntry['route']
  effect: CatalogEntry['effect']
  /** For route `cli`: the eight76 command. */
  cli?: string
  /** The name passed to `registerTool` (the legacy tool name until Phase 3b). */
  registeredName: string
  /** `definition.description`. */
  description: string
  /** Normalized to a Zod object (the lenient clone when registered through the wrappers). */
  inputSchema: z.ZodObject
  annotations?: ToolAnnotations
  /** The input field a ref fills in `projects_read` / `projects_write`. */
  refParam?: string
  handler: OperationHandler
  /** Set for tools registered by a hosted extension pack. */
  pack?: string
}
