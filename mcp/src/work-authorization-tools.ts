import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  authorizationRecordSchema,
  sessionAuthorizationSchema,
} from '@876/projects/contracts'
import { z } from 'zod'
import type { Config } from './config.js'
import { resolveWorkSession } from './work-session.js'
import { toolError, toolSuccess } from './format.js'

export function registerWorkAuthorizationTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'authorization.create',
    {
      description:
        'Record explicit user authorization evidence for the bound native session and Issue. Grants accumulate; revocations and prohibition lifts must be explicit. Do not infer merge or documentation authorization from implementNow.',
      inputSchema: authorizationRecordSchema,
      outputSchema: z.object({ authorization: sessionAuthorizationSchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      const issue = await client.issues.retrieve(
        config.organizationId,
        input.issueId
      )
      if (issue.error) return toolError(issue.error)
      if (!issue.data.projectId)
        return toolError({
          code: 'projects/issue-project-required',
          message:
            'Select a project for this issue before authorizing execution work.',
        })
      const session = await resolveWorkSession(
        client,
        config,
        issue.data.projectId
      )
      if (session.error) return toolError(session.error)
      const result = await client.delivery.sessions.recordAuthorization(
        config.organizationId,
        session.data.id,
        input
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Recorded session authorization evidence.', {
            authorization: result.data,
          })
    }
  )
}
