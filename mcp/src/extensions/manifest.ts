import type { McpExtensions } from './types.js'

/**
 * Community MCP extension manifest: no tool packs, so the server exposes only
 * the built-in tools. Extension tools are in the
 * `full` profile only, because the default profiles list tools by name.
 */
export const mcpExtensions: McpExtensions = { toolPacks: [] }
