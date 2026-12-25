import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  createTeamSchema,
  teamRoleSchema,
  updateTeamSchema,
} from '@876/projects/teams'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { CREATES, DELETES, READS, UPDATES } from './record-annotations.js'
import { teamActor } from './team-actor.js'

const team = z.string().trim().min(1).describe('Team ID.')
const membership = z
  .string()
  .trim()
  .min(1)
  .describe('Organization membership ID; member list returns it.')

const create = createTeamSchema.shape
const update = updateTeamSchema.shape

export const teamListSchema = z.strictObject({
  includeRetired: z.boolean().optional().describe('Include retired Teams.'),
  limit: z.number().int().min(1).max(100).optional().describe('Page size.'),
  startingAfter: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('ID of the last Team of the page before.'),
})

const settings = {
  description: update.description.describe('What the Team does, in Markdown.'),
  icon: update.icon.describe('Icon name. Null clears it.'),
  color: update.color.describe('Six-digit hex color. Null clears it.'),
  accessMode: update.accessMode.describe('open, closed or private.'),
  nonMemberAccess: update.nonMemberAccess.describe(
    'What non-members may do: view, comment, contribute or none.'
  ),
  allowGuests: update.allowGuests.describe('Whether guests may join.'),
  timezone: update.timezone.describe('IANA time zone. Null clears it.'),
  triageEnabled: update.triageEnabled.describe('Turn the Team triage on.'),
  triageApiEnabled: update.triageApiEnabled.describe(
    'Send Issues created through the API to triage.'
  ),
  triageOwnerUserId: update.triageOwnerUserId.describe(
    'User ID of the triage owner. Null clears it.'
  ),
  triageRotationUserIds: update.triageRotationUserIds.describe(
    'User IDs in the triage rotation.'
  ),
}

export const teamCreateSchema = z.strictObject({
  ...settings,
  name: create.name.describe('Team name.'),
  key: create.key.describe('2 to 10 capitals and digits, e.g. WEB.'),
  slug: create.slug.describe('Kebab-case slug.'),
})
export const teamUpdateSchema = z.strictObject({
  team,
  name: update.name.describe('Team name.'),
  ...settings,
})

export function registerTeamTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'team.list',
    {
      description: 'List the Teams the configured user may see.',
      inputSchema: teamListSchema,
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.list(
        config.organizationId,
        args,
        actor.options
      )
      if (result.error) return toolError(result.error)
      const lines = result.data.data.map(
        (row) => `${row.id} ${row.key} — ${row.name}`
      )
      return toolSuccess([`${lines.length} Teams`, ...lines].join('\n'), {
        teams: result.data.data,
        hasMore: result.data.has_more,
      })
    })
  )
  server.registerTool(
    'team.get',
    {
      description: 'Read one Team with its key, access mode and settings.',
      inputSchema: z.strictObject({ team }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.retrieve(
        config.organizationId,
        args.team,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        team: result.data,
      })
    })
  )
  server.registerTool(
    'team.create',
    {
      description: 'Create a Team owned by the configured user.',
      inputSchema: teamCreateSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.create(
        config.organizationId,
        args,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        team: result.data,
      })
    })
  )
  server.registerTool(
    'team.update',
    {
      description: 'Change the name, access or triage settings of a Team.',
      inputSchema: teamUpdateSchema,
      annotations: UPDATES,
    },
    withToolErrorBoundary(async ({ team: id, ...input }) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.update(
        config.organizationId,
        id,
        input,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        team: result.data,
      })
    })
  )
  server.registerTool(
    'team.retire',
    {
      description: 'Retire a Team. Its Issues and other records stay.',
      inputSchema: z.strictObject({ team }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.retire(
        config.organizationId,
        args.team,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} retired`, { team: result.data })
    })
  )
  server.registerTool(
    'team_member.list',
    {
      description: 'List the members of a Team and their Team roles.',
      inputSchema: z.strictObject({ team }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.members.list(
        config.organizationId,
        args.team,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.data.length} members`, {
        members: result.data.data,
      })
    })
  )
  server.registerTool(
    'team_member.add',
    {
      description: 'Add an organization member to a Team as owner or member.',
      inputSchema: z.strictObject({
        team,
        membership,
        role: teamRoleSchema
          .optional()
          .describe('owner or member. Defaults to member.'),
      }),
      annotations: CREATES,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.members.add(
        config.organizationId,
        args.team,
        { membershipId: args.membership, role: args.role },
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.membershipId} added as ${result.data.role}`,
        result.data
      )
    })
  )
  server.registerTool(
    'team_member.remove',
    {
      description: 'Remove one member from a Team by their membership ID.',
      inputSchema: z.strictObject({ team, membership }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.teams.members.remove(
        config.organizationId,
        args.team,
        args.membership,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.membershipId} removed`, result.data)
    })
  )
}
