import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import { effectiveAuthorityRole } from './authorization.js'
import type { Config } from './config.js'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'
import { DELETES, UPDATES } from './record-annotations.js'
import { requiredTimestampSchema } from './schemas.js'
import {
  getTimeOperatorClient,
  toTimeContext,
  unixToDateOnly,
} from './time-client.js'

const timeEntry = z.string().trim().min(1).describe('Time entry ID.')
const user = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe(
    'User who owns the entry. Defaults to the configured user; a worker may name no other.'
  )
const ref = z.string().trim().min(1).nullable().optional()

export const timeEntryUpdateSchema = z.strictObject({
  timeEntry,
  user,
  project: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Project ID the time was spent on.'),
  issue: ref.describe('Issue ID; null clears it.'),
  goal: ref.describe('Goal ID; null clears it.'),
  taskList: ref.describe('Task list ID; null clears it.'),
  startedAt: requiredTimestampSchema
    .optional()
    .describe('Start as Unix seconds or an ISO-8601 date string.'),
  endedAt: requiredTimestampSchema
    .optional()
    .describe('End as Unix seconds or an ISO-8601 date string.'),
  durationMinutes: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Duration in minutes.'),
  billable: z.boolean().optional().describe('Whether the time is billable.'),
  note: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .optional()
    .describe('Markdown note; null clears it.'),
})

/**
 * Whose entry the caller may change. A worker changes only the entries of its
 * own user; the API refuses an entry that user does not own.
 */
function entryOwner(
  config: Config,
  named: string | undefined
): { userId: string; worker: boolean } | { refused: ToolResult } {
  const worker = effectiveAuthorityRole(config) !== 'orchestrator'
  if (worker && named && named !== config.defaultUserId)
    return {
      refused: toolError(
        'auth/forbidden-capability',
        'A worker may change only its own time entries.'
      ),
    }
  const userId = named ?? config.defaultUserId
  if (!userId)
    return {
      refused: toolError(
        'projects/time-entry-user-required',
        'A user ID is required so ownership remains enforceable. Pass user or configure a default user.'
      ),
    }
  return { userId, worker }
}

/**
 * The host Time client when it holds this entry, or null when the entry is in
 * the Projects store. Time takes no owner argument, so a worker's ownership is
 * checked here.
 */
async function hostTimeFor(
  client: ProjectsOperatorClient,
  config: Config,
  entryId: string,
  owner: { userId: string; worker: boolean }
) {
  const time = await getTimeOperatorClient(config, client)
  if (!time) return { time: null }
  const found = await time.entries.retrieve(config.organizationId, entryId)
  if (found.error)
    return found.error.code.includes('not-found')
      ? { time: null }
      : { refused: toolError(found.error) }
  if (owner.worker && found.data.workerId !== owner.userId)
    return {
      refused: toolError(
        'auth/forbidden-capability',
        'A worker may change only its own time entries.'
      ),
    }
  return { time }
}

export function registerTimeEntryTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'time_entry.update',
    {
      description: 'Change a time entry that has not been submitted or locked.',
      inputSchema: timeEntryUpdateSchema,
      annotations: UPDATES,
    },
    withToolErrorBoundary(async (args) => {
      const {
        timeEntry: entryId,
        user: named,
        project,
        issue,
        goal,
        taskList,
        ...values
      } = args
      const changes = [project, issue, goal, taskList, ...Object.values(values)]
      if (changes.every((value) => value === undefined))
        return toolError(
          'validation/invalid-arguments',
          'Pass at least one field to change.'
        )
      const owner = entryOwner(config, named)
      if ('refused' in owner) return owner.refused
      const host = await hostTimeFor(client, config, entryId, owner)
      if (host.refused) return host.refused

      if (host.time) {
        if (
          goal !== undefined ||
          taskList !== undefined ||
          values.billable !== undefined
        )
          return toolError(
            'validation/invalid-arguments',
            'This entry is stored in Time, which has no goal, taskList or billable.'
          )
        if (issue === null && !project)
          return toolError(
            'validation/invalid-arguments',
            'Pass project when clearing the issue.'
          )
        const { billable: _billable, ...fields } = values
        const result = await host.time.entries.update(
          config.organizationId,
          entryId,
          {
            ...fields,
            ...(fields.startedAt !== undefined
              ? { workDate: unixToDateOnly(fields.startedAt) }
              : {}),
            ...toTimeContext(project, issue ?? undefined),
          }
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(`${result.data.id} updated`, {
          timeEntry: result.data,
        })
      }

      const result = await client.timeEntries.update(
        config.organizationId,
        entryId,
        owner.userId,
        {
          ...values,
          ...(project !== undefined ? { projectId: project } : {}),
          ...(issue !== undefined ? { issueId: issue } : {}),
          ...(goal !== undefined ? { goalId: goal } : {}),
          ...(taskList !== undefined ? { taskListId: taskList } : {}),
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} updated`, {
        timeEntry: result.data,
      })
    })
  )
  server.registerTool(
    'time_entry.delete',
    {
      description: 'Delete a time entry that has not been submitted or locked.',
      inputSchema: z.strictObject({ timeEntry, user }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const owner = entryOwner(config, args.user)
      if ('refused' in owner) return owner.refused
      const host = await hostTimeFor(client, config, args.timeEntry, owner)
      if (host.refused) return host.refused
      const result = host.time
        ? await host.time.entries.delete(config.organizationId, args.timeEntry)
        : await client.timeEntries.delete(
            config.organizationId,
            args.timeEntry,
            owner.userId
          )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} deleted`, {
        timeEntry: result.data,
      })
    })
  )
}
