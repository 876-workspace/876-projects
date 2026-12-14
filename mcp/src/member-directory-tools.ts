import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  directoryMembersListSchema,
  directoryMembersQuerySchema,
} from '@876/projects/contracts'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

export function registerMemberDirectoryTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'member.list',
    {
      description:
        'Find active Projects members by name, optionally limited to the explicit members of a visible Project. Use position, role and ID to distinguish matching names; ask before assigning when the name is ambiguous.',
      inputSchema: directoryMembersQuerySchema,
      outputSchema: directoryMembersListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    withToolErrorBoundary(async (input) => {
      const result = await client.members.list(config.organizationId, input)
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.members.length} matching members`,
        result.data
      )
    })
  )
}
