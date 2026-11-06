import { prisma } from '../../db/index.js'
import type { TeamCycleSettingsInput } from './team-cycle-settings.schemas.js'

export function getSettings(tenantId: string, teamId: string) {
  return prisma.teamCycleSettings.findUnique({
    where: { tenantId_teamId: { tenantId, teamId } },
  })
}

export function putSettings(
  tenantId: string,
  teamId: string,
  data: TeamCycleSettingsInput
) {
  return prisma.teamCycleSettings.upsert({
    where: { tenantId_teamId: { tenantId, teamId } },
    create: { tenantId, teamId, ...data },
    update: data,
  })
}
