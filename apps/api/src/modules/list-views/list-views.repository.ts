import {
  VIEW_PREFERENCES_KEY,
  viewPreferenceMapSchema,
} from '@876/projects/preferences'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

export function findView(tenantId: string, id: string) {
  return prisma.projectsListView.findFirst({ where: { tenantId, id } })
}

export type ListViewRow = NonNullable<Awaited<ReturnType<typeof findView>>>

/**
 * The caller's own views and the shared ones. Without a project only the
 * workspace's views; with one, that project's views as well.
 */
export function listViews(
  tenantId: string,
  query: { resourceKey: string; projectId?: string; userId: string | null }
) {
  return prisma.projectsListView.findMany({
    where: {
      tenantId,
      resourceKey: query.resourceKey,
      AND: [
        {
          OR: [
            { visibility: 'organization' },
            ...(query.userId ? [{ ownerUserId: query.userId }] : []),
          ],
        },
        {
          OR: [
            { projectId: null },
            ...(query.projectId ? [{ projectId: query.projectId }] : []),
          ],
        },
      ],
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 200,
  })
}

export function createView(data: Prisma.ProjectsListViewUncheckedCreateInput) {
  return prisma.projectsListView.create({ data })
}

/** Writes only when the row still has the revision the caller read. */
export async function updateView(
  tenantId: string,
  id: string,
  expectedRevision: number,
  data: Prisma.ProjectsListViewUncheckedUpdateManyInput
) {
  const result = await prisma.projectsListView.updateMany({
    where: { tenantId, id, revision: expectedRevision },
    data: { ...data, revision: expectedRevision + 1 },
  })
  return result.count === 1
}

export async function deleteView(tenantId: string, id: string) {
  await prisma.projectsListView.deleteMany({ where: { tenantId, id } })
}

/** How many people have each saved view as a favourite. */
export async function favoriteCounts(organizationId: string) {
  const rows = await prisma.preferenceValue.findMany({
    where: { organizationId, key: VIEW_PREFERENCES_KEY, scopeType: 'user' },
    select: { value: true },
  })
  const counts = new Map<string, number>()
  for (const row of rows) {
    const parsed = viewPreferenceMapSchema.safeParse(row.value)
    if (!parsed.success) continue
    for (const preference of Object.values(parsed.data))
      for (const ref of preference.favoriteViewRefs)
        if (ref.startsWith('saved:'))
          counts.set(ref.slice(6), (counts.get(ref.slice(6)) ?? 0) + 1)
  }
  return counts
}
