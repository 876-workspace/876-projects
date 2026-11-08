/**
 * Fixture MCP manifest. Substituted for `mcp/src/extensions/manifest` through
 * `PROJECTS_MCP_EXTENSIONS_ENTRY`, it registers one marker tool.
 */
import { z } from 'zod'
import type { McpExtensions } from '../../../mcp/src/extensions/types'
import './sdk'
import { FIXTURE_MARKER, FIXTURE_MODULE } from './marker'

export const mcpExtensions: McpExtensions = {
  toolPacks: [
    {
      id: FIXTURE_MODULE,
      register(server, { withToolErrorBoundary }) {
        server.registerTool(
          'fixture_ping',
          {
            description: `Fixture extension tool. ${FIXTURE_MARKER}`,
            inputSchema: z.object({}),
          },
          withToolErrorBoundary(async () => ({
            content: [{ type: 'text' as const, text: FIXTURE_MARKER }],
          }))
        )
      },
    },
  ],
}
