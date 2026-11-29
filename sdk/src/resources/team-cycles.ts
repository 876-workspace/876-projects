import { z } from 'zod'

import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { cycleListSchema, cycleSchema } from '../types.js'
import type { TeamRequestOptions } from './teams.js'

export const teamCycleSettingsSchema = z.object({
  tenantId: z.string().optional(),
  teamId: z.string().optional(),
  enabled: z.boolean(),
  durationWeeks: z.number(),
  cooldownWeeks: z.number(),
  startWeekday: z.number(),
  timezone: z.string(),
  upcomingCount: z.number(),
  autoAddActiveIssues: z.boolean(),
  rollover: z.boolean(),
})
export type TeamCycleSettings = z.infer<typeof teamCycleSettingsSchema>
export type TeamCycleSettingsInput = Omit<
  TeamCycleSettings,
  'tenantId' | 'teamId'
>

function context(options: TeamRequestOptions) {
  return {
    signal: options.signal,
    headers: options.actorMembershipId
      ? { 'x-actor-membership-id': options.actorMembershipId }
      : undefined,
  }
}

export function createTeamCyclesResource(runtime: Runtime) {
  const root = (organizationId: string, teamId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/teams/${encodeURIComponent(teamId)}`
  return {
    getSettings(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, teamId)}/cycle-settings`,
          ...context(options),
        },
        teamCycleSettingsSchema
      )
    },
    putSettings(
      organizationId: string,
      teamId: string,
      input: TeamCycleSettingsInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(organizationId, teamId)}/cycle-settings`,
          body: input,
          ...context(options),
        },
        teamCycleSettingsSchema
      )
    },
    list(
      organizationId: string,
      teamId: string,
      query: { status?: 'upcoming' | 'active' | 'completed' } = {},
      options: TeamRequestOptions = {}
    ) {
      const qs = query.status ? `?status=${query.status}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, teamId)}/cycles${qs}`,
          ...context(options),
        },
        cycleListSchema
      )
    },
    /** The active Team cycle; its `progress` is the derived progress. */
    current(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, teamId)}/cycles/current`,
          ...context(options),
        },
        cycleSchema
      )
    },
  }
}
