import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { DELETES } from './record-annotations.js'

export function registerIssueDeleteTool(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'issue.delete',
    {
      description: 'Delete an Issue, found by its key or its ID.',
      inputSchema: z.strictObject({
        issue: z.string().trim().min(1).describe('Issue key or ID.'),
      }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.issues.delete(
        config.organizationId,
        args.issue
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${args.issue} deleted`, { issue: result.data })
    })
  )
}
