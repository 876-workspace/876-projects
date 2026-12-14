import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { goalCommentSchema } from '@876/projects/contracts'

import { requireWriteCapability } from './authorization.js'
import { hasWriteScope, type Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

const goal = z.string().trim().min(1).describe('Existing Goal database ID.')
const commentListInput = z.strictObject({ goal })
const commentCreateInput = commentListInput.extend({
  body: z.string().trim().min(1).max(10_000).describe('Comment in Markdown.'),
})

export function registerGoalCommentTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'goal_comment.list',
    {
      description: 'Read the comments on a Goal by its database ID.',
      inputSchema: commentListInput,
      outputSchema: z.object({ comments: z.array(goalCommentSchema) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    withToolErrorBoundary(async ({ goal }) => {
      const result = await client.goals.comments.list(
        config.organizationId,
        goal
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.data.length} Goal comments`, {
        comments: result.data.data,
      })
    })
  )

  server.registerTool(
    'goal_comment.create',
    {
      description:
        'Add a Markdown comment to a Goal as the configured signed-in user.',
      inputSchema: commentCreateInput,
      outputSchema: z.object({ comment: goalCommentSchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async ({ goal, body }) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const denied = requireWriteCapability(config, 'goal.manage')
      if (denied) return denied
      // Goal comments currently require an API user author. A delegated
      // execution cannot borrow the operator's configured user ID.
      if (!config.defaultUserId || config.principal || config.delegationToken)
        return toolError(
          'projects/forbidden',
          'A signed-in user is required to comment on a Goal.'
        )
      const result = await client.goals.comments.create(
        config.organizationId,
        goal,
        {
          body,
          authorUserId: config.defaultUserId,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess('Added a Goal comment.', { comment: result.data })
    })
  )
}
