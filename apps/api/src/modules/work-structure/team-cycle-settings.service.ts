import * as repository from './team-cycle-settings.repository.js'
import type { TeamCycleSettingsInput } from './team-cycle-settings.schemas.js'

const defaults: TeamCycleSettingsInput = {
  enabled: false,
  durationWeeks: 2,
  cooldownWeeks: 0,
  startWeekday: 1,
  timezone: 'UTC',
  upcomingCount: 2,
  autoAddActiveIssues: false,
  rollover: true,
}

export async function getSettings(tenantId: string, teamId: string) {
  return {
    data: (await repository.getSettings(tenantId, teamId)) ?? {
      tenantId,
      teamId,
      ...defaults,
    },
    error: null,
  }
}

export async function putSettings(
  tenantId: string,
  teamId: string,
  input: TeamCycleSettingsInput
) {
  return {
    data: await repository.putSettings(tenantId, teamId, input),
    error: null,
  }
}
