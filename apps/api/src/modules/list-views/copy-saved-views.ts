import { VIEW_PREFERENCES_KEY } from '@876/projects/preferences'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { convertSavedView, movePreferenceKeys } from './convert-saved-views.js'

export type CopyReport = {
  subjects: Record<
    string,
    { found: number; copy: number; alreadyThere: number; unconvertible: number }
  >
  unconvertible: Array<{ id: string; subjectType: string; reason: string }>
  /** Preference records that gained a new key. */
  preferences: number
}

const BATCH = 200

/**
 * Reads every saved view and view preference. With `apply` it inserts the
 * converted views under their existing IDs and adds the new preference keys;
 * without it, it only counts. `tenantId` limits a run to one tenant.
 */
export async function copyListViews(options: {
  apply: boolean
  tenantId?: string
  organizationId?: string
}): Promise<CopyReport> {
  const report: CopyReport = {
    subjects: {},
    unconvertible: [],
    preferences: 0,
  }

  let after: string | undefined
  for (;;) {
    const rows = await prisma.savedView.findMany({
      where: {
        ...(options.tenantId ? { tenantId: options.tenantId } : {}),
        ...(after ? { id: { gt: after } } : {}),
      },
      orderBy: { id: 'asc' },
      take: BATCH,
    })
    if (rows.length === 0) break
    after = rows.at(-1)!.id

    const there = new Set(
      (
        await prisma.projectsListView.findMany({
          where: { id: { in: rows.map((row) => row.id) } },
          select: { id: true },
        })
      ).map((row) => row.id)
    )
    for (const row of rows) {
      const counts = (report.subjects[row.subjectType] ??= {
        found: 0,
        copy: 0,
        alreadyThere: 0,
        unconvertible: 0,
      })
      counts.found += 1
      if (there.has(row.id)) {
        counts.alreadyThere += 1
        continue
      }
      const converted = convertSavedView(row)
      if (!converted.data) {
        counts.unconvertible += 1
        report.unconvertible.push({
          id: row.id,
          subjectType: row.subjectType,
          reason: converted.reason,
        })
        continue
      }
      counts.copy += 1
      if (options.apply)
        await prisma.projectsListView.create({
          data: {
            ...converted.data,
            definition: converted.data.definition as Prisma.InputJsonValue,
          },
        })
    }
  }

  const preferences = await prisma.preferenceValue.findMany({
    where: {
      key: VIEW_PREFERENCES_KEY,
      scopeType: 'user',
      ...(options.organizationId
        ? { organizationId: options.organizationId }
        : {}),
    },
    select: { id: true, value: true },
  })
  for (const preference of preferences) {
    const next = movePreferenceKeys(preference.value)
    if (!next) continue
    report.preferences += 1
    if (options.apply)
      await prisma.preferenceValue.update({
        where: { id: preference.id },
        data: {
          value: next as Prisma.InputJsonValue,
          revision: { increment: 1 },
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        },
      })
  }
  return report
}
