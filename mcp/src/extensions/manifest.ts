import type { McpExtensions } from './types.js'

/**
 * Community MCP extension manifest: no tool packs, so the server exposes only
 * the built-in tools. A hosted distribution replaces this module at build time
 * and in development by pointing `PROJECTS_MCP_EXTENSIONS_ENTRY` at a private
 * module exporting the same `mcpExtensions` shape. Extension tools are in the
 * `full` profile only, because the default profiles list tools by name.
 */
export const mcpExtensions: McpExtensions = { toolPacks: [] }
