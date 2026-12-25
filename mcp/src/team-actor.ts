import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'
import { toolError, type ToolResult } from './format.js'

const DIRECTORY_PAGE = 100

/**
 * Team and Issue template routes act as a person. A service caller names that
 * person by organization Membership, found here from the configured user.
 */
export async function teamActor(
  client: ProjectsOperatorClient,
  config: Config
): Promise<
  | { options: { actorMembershipId: string }; refused?: never }
  | { options?: never; refused: ToolResult }
> {
  if (!config.defaultUserId)
    return {
      refused: toolError(
        'projects/actor-required',
        'Teams and Issue templates act as a person. Set PROJECTS_DEFAULT_USER_ID or run eight76 login --user <your user id>.'
      ),
    }
  let startingAfter: string | undefined
  do {
    const page = await client.members.list(config.organizationId, {
      limit: DIRECTORY_PAGE,
      ...(startingAfter ? { startingAfter } : {}),
    })
    if (page.error) return { refused: toolError(page.error) }
    const member = page.data.members.find(
      (entry) => entry.userId === config.defaultUserId
    )
    if (member) return { options: { actorMembershipId: member.membershipId } }
    startingAfter = page.data.nextStartingAfter ?? undefined
  } while (startingAfter)
  return {
    refused: toolError(
      'projects/forbidden',
      `User ${config.defaultUserId} has no active membership in this organization.`
    ),
  }
}
