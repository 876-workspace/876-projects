import { prisma } from '../db/index.js'

type Named = { id: string; name: string }

/** What the caller may read; undefined means no limit. */
export type NameScope = {
  projectIds?: readonly string[]
  teamIds?: readonly string[]
}

/** Read only when an event names a record, so most pages never ask. */
export type NameAccess = () => Promise<NameScope>

/** For callers that cannot say who is reading: names nothing that is private. */
export const NO_NAME_ACCESS: NameAccess = async () => ({
  projectIds: [],
  teamIds: [],
})

/** For records that always belong to a project. */
function inProject({ projectIds }: NameScope) {
  return projectIds ? { projectId: { in: [...projectIds] } } : {}
}

/**
 * For records that may have no project or Team: without one they are shared,
 * with one the reader needs it.
 */
function inProjectAndTeam({ projectIds, teamIds }: NameScope) {
  return [
    projectIds
      ? { OR: [{ projectId: null }, { projectId: { in: [...projectIds] } }] }
      : {},
    teamIds ? { OR: [{ teamId: null }, { teamId: { in: [...teamIds] } }] } : {},
  ]
}

/** Which Projects record an id names, by its prefix. */
const LOOKUPS: Record<
  string,
  (tenantId: string, ids: string[], scope: NameScope) => Promise<Named[]>
> = {
  prj: async (tenantId, ids, { projectIds }) =>
    prisma.project.findMany({
      where: {
        tenantId,
        id: {
          in: projectIds ? ids.filter((id) => projectIds.includes(id)) : ids,
        },
      },
      select: { id: true, name: true },
    }),
  iss: async (tenantId, ids, scope) =>
    (
      await prisma.issue.findMany({
        where: { tenantId, id: { in: ids }, AND: inProjectAndTeam(scope) },
        select: { id: true, identifier: true },
      })
    ).map((row) => ({ id: row.id, name: row.identifier })),
  ms: async (tenantId, ids, scope) =>
    prisma.goal.findMany({
      where: { tenantId, id: { in: ids }, ...inProject(scope) },
      select: { id: true, name: true },
    }),
  cyc: async (tenantId, ids, scope) =>
    prisma.cycle.findMany({
      where: { tenantId, id: { in: ids }, AND: inProjectAndTeam(scope) },
      select: { id: true, name: true },
    }),
  team: async (tenantId, ids, { teamIds }) =>
    prisma.team.findMany({
      where: {
        tenantId,
        id: { in: teamIds ? ids.filter((id) => teamIds.includes(id)) : ids },
      },
      select: { id: true, name: true },
    }),
  lbl: async (tenantId, ids) =>
    prisma.label.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true },
    }),
  tl: async (tenantId, ids, scope) =>
    prisma.taskList.findMany({
      where: { tenantId, id: { in: ids }, ...inProject(scope) },
      select: { id: true, name: true },
    }),
  wfs: async (tenantId, ids) =>
    prisma.workflowState.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true },
    }),
  ini: async (tenantId, ids) =>
    prisma.initiative.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true },
    }),
  rel: async (tenantId, ids, scope) =>
    prisma.release.findMany({
      where: { tenantId, id: { in: ids }, ...inProject(scope) },
      select: { id: true, name: true },
    }),
}

/**
 * Adds the names of the records an event's two values point at. A value that
 * is not a Projects record id, or names a record that is gone or that the
 * caller cannot read, gets null.
 * People are named by the client, which holds the member directory.
 */
export async function withRecordNames<
  Item extends Record<From | To, string | null>,
  From extends string,
  To extends string,
>(
  tenantId: string,
  items: readonly Item[],
  keys: { from: From; to: To },
  access: NameAccess
): Promise<(Item & { fromName: string | null; toName: string | null })[]> {
  const wanted = new Map<string, Set<string>>()
  for (const item of items)
    for (const value of [item[keys.from], item[keys.to]]) {
      if (!value) continue
      const prefix = value.slice(0, value.indexOf('_'))
      if (!Object.hasOwn(LOOKUPS, prefix)) continue
      const ids = wanted.get(prefix) ?? new Set<string>()
      wanted.set(prefix, ids.add(value))
    }

  const names = new Map<string, string>()
  const scope = wanted.size ? await access() : {}
  const found = await Promise.all(
    [...wanted].map(([prefix, ids]) =>
      LOOKUPS[prefix]!(tenantId, [...ids], scope)
    )
  )
  for (const row of found.flat()) names.set(row.id, row.name)

  return items.map((item) => ({
    ...item,
    fromName: names.get(item[keys.from] ?? '') ?? null,
    toName: names.get(item[keys.to] ?? '') ?? null,
  }))
}
