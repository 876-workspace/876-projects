import type { ViewOptionRecord, ViewOptions } from '@876/projects/list-views'

import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'

const PAGE_SIZE = 50

/** The projects and teams the caller may read; null or undefined means all. */
export type OptionScope = {
  projectIds: ReadonlySet<string> | null
  teamIds: readonly string[] | undefined
}

type Search = { q?: string; cursor?: string; ids?: readonly string[] }
type Named = { id: string; name: string }

/** The arguments every kind shares: search, order and one page. */
function page(tenantId: string, search: Search) {
  return {
    where: {
      tenantId,
      ...(search.ids
        ? { id: { in: [...search.ids] } }
        : search.q
          ? { name: { contains: search.q, mode: 'insensitive' as const } }
          : {}),
    },
    orderBy: [{ name: 'asc' as const }, { id: 'asc' as const }],
    select: { id: true, name: true },
    ...(search.ids
      ? {}
      : {
          take: PAGE_SIZE + 1,
          ...(search.cursor ? { cursor: { id: search.cursor }, skip: 1 } : {}),
        }),
  }
}

/** Rows of one kind that the caller may read. */
function find(
  record: ViewOptionRecord,
  tenantId: string,
  search: Search,
  scope: OptionScope
): Promise<Named[]> {
  const args = page(tenantId, search)
  const projects = scope.projectIds ? { in: [...scope.projectIds] } : undefined
  const inProjects = projects ? { projectId: projects } : {}
  switch (record) {
    case 'project':
      return prisma.project.findMany({
        ...args,
        where: {
          AND: [args.where, projects ? { id: projects } : {}],
          // A chip still names a project archived after the view was saved.
          ...(search.ids ? {} : { archivedAt: null }),
        },
      })
    case 'initiative':
      return prisma.initiative.findMany({
        ...args,
        where: { ...args.where, ...(search.ids ? {} : { archivedAt: null }) },
      })
    case 'goal':
      return prisma.goal.findMany({
        ...args,
        where: { ...args.where, ...inProjects, deletedAt: null },
      })
    case 'release':
      return prisma.release.findMany({
        ...args,
        where: { ...args.where, ...inProjects },
      })
    case 'team':
      return prisma.team.findMany({
        ...args,
        where: {
          AND: [
            args.where,
            scope.teamIds ? { id: { in: [...scope.teamIds] } } : {},
          ],
          // A chip still names a team retired after it was chosen.
          ...(search.ids ? {} : { retiredAt: null }),
        },
      })
    case 'task-list':
      return prisma.taskList.findMany({
        ...args,
        where: { ...args.where, ...inProjects, deletedAt: null },
      })
    case 'cycle':
      return prisma.cycle.findMany({
        ...args,
        where: {
          ...args.where,
          deletedAt: null,
          AND: [
            projects ? { OR: [{ projectId: null }, inProjects] } : {},
            scope.teamIds
              ? {
                  OR: [
                    { teamId: null },
                    { teamId: { in: [...scope.teamIds] } },
                  ],
                }
              : {},
          ],
        },
      })
  }
}

/** The names a relation filter offers, one page at a time, or those of `ids`. */
export async function viewOptions(
  organizationId: string,
  query: Search & { record: ViewOptionRecord },
  scope: OptionScope
): Promise<
  { data: ViewOptions; error: null } | { data: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const rows = await find(query.record, tenant.id, query, scope)
  const more = !query.ids && rows.length > PAGE_SIZE
  const shown = more ? rows.slice(0, PAGE_SIZE) : rows
  return {
    data: {
      object: 'view_options',
      data: shown.map((row) => ({ value: row.id, label: row.name })),
      next_cursor: more ? shown.at(-1)!.id : null,
    },
    error: null,
  }
}
