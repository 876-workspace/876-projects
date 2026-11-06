import { prisma } from '../../db/index.js'
import type { ImportRowInput } from './import.types.js'
import type { LinearRefs } from './linear-import.types.js'

/**
 * Issues from a private Linear Team may only land in a 876 Team that is
 * private too, and in a Project that no non-private Team can reach. Anything
 * else would widen who can read them, so the whole import is blocked.
 */
export async function findLinearPrivacyWidening(
  tenantId: string,
  jobProjectId: string | null,
  refs: Pick<LinearRefs, 'teams'>,
  rows: ImportRowInput[]
): Promise<string[]> {
  const violations = new Set<string>()
  for (const linearTeam of refs.teams.filter((team) => team.private)) {
    const items = rows.flatMap((row) =>
      row.kind === 'work-item' && row.workItem.linear?.teamKey === linearTeam.key
        ? [row.workItem]
        : []
    )
    if (items.length === 0) continue
    const team = await prisma.team.findFirst({
      where: { tenantId, key: linearTeam.key, status: 'active' },
      select: { accessMode: true },
    })
    // No matching Team means the rows fail on their own; nothing is written.
    if (!team) continue
    if (team.accessMode !== 'private')
      violations.add(
        `Linear Team '${linearTeam.key}' is private but the matching 876 Team is ${team.accessMode}.`
      )
    const projectNames = new Set(
      items.flatMap((item) =>
        !item.projectId &&
        !item.projectKey &&
        !jobProjectId &&
        item.linear?.projectName
          ? [item.linear.projectName]
          : []
      )
    )
    const projects = await prisma.project.findMany({
      where: {
        tenantId,
        OR: [
          ...(jobProjectId ? [{ id: jobProjectId }] : []),
          ...[...projectNames].map((name) => ({
            name: { equals: name, mode: 'insensitive' as const },
          })),
        ],
      },
      select: { id: true, name: true, teams: { select: { team: { select: { key: true, accessMode: true } } } } },
    })
    for (const project of projects)
      for (const link of project.teams)
        if (link.team.accessMode !== 'private')
          violations.add(
            `Project '${project.name}' is shared with Team '${link.team.key}', which is not private, so it cannot hold issues from private Linear Team '${linearTeam.key}'.`
          )
  }
  return [...violations]
}
