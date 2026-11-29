import { prisma } from '../../db/index.js'
import { serializeTeam } from './teams.serializers.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

/**
 * Import-only Project to Team membership. It adds nothing a human could not
 * grant, never changes an existing association, and never demotes a lead: the
 * first Team of a Project becomes its lead, later ones contribute.
 */
export async function importProjectTeamMembership(
  tenantId: string,
  projectId: string,
  teamId: string
): Promise<'created' | 'exists'> {
  const existing = await prisma.projectTeam.findUnique({
    where: { projectId_teamId: { projectId, teamId } },
    select: { id: true },
  })
  if (existing) return 'exists'
  const lead = await prisma.projectTeam.findFirst({
    where: { tenantId, projectId, role: 'lead' },
    select: { id: true },
  })
  try {
    await prisma.projectTeam.create({
      data: {
        id: generateId('projectTeam'),
        tenantId,
        projectId,
        teamId,
        role: lead ? 'contributor' : 'lead',
        createdAt: toDbUnixSeconds(nowUnixSeconds()),
      },
    })
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return 'exists'
    throw error
  }
  return 'created'
}

/** Access modes of the Teams with these ids, for import privacy checks. */
export async function listTeamAccessModes(
  tenantId: string,
  teamIds: string[]
): Promise<Map<string, string>> {
  const rows = await prisma.team.findMany({
    where: { tenantId, id: { in: teamIds } },
    select: { id: true, accessMode: true },
  })
  return new Map(rows.map((row) => [row.id, row.accessMode]))
}

/**
 * Teams a machine credential may disclose: active Teams with open access only.
 * Private and restricted Teams never reach an integration client.
 */
export async function listIntegrationVisibleTeams(tenantId: string) {
  const rows = await prisma.team.findMany({
    where: { tenantId, accessMode: 'open', retiredAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return rows.map(serializeTeam)
}
