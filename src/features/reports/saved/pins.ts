import 'server-only'

import type { SavedView } from '@876/projects/contracts'
import {
  projectsReportRegistry,
  savedReportDisplaySchema,
  type SavedReportDisplay,
} from '@876/projects/reports'

import { projects } from '@/lib/clients/projects'
import type { reportActor } from './load'

export type PinInput =
  | { type: 'report'; key: string; pinned: boolean }
  | { type: 'saved'; id: string; pinned: boolean }

type Failure = { code: string; message: string }

const NOT_FOUND: Failure = {
  code: 'projects/saved-view-not-found',
  message: 'That saved report was not found.',
}

const displayOf = (row: SavedView): SavedReportDisplay => {
  const parsed = savedReportDisplaySchema.safeParse(row.display)
  return parsed.success ? parsed.data : { view: 'table', pinned: false }
}

/**
 * Pins or unpins a report for the acting user. Their own saved report carries
 * the flag itself; a built-in report or someone else's saved report is pinned by
 * a personal row that only names it.
 */
export async function setReportPin(
  orgId: string,
  actor: ReturnType<typeof reportActor>,
  input: PinInput
): Promise<{ error: Failure | null }> {
  const listed = await projects.savedViews.list(orgId, {
    subjectType: 'report',
    ...actor,
  })
  if (listed.error) return { error: listed.error }
  const rows = listed.data.data
  const mine = rows.filter((row) => row.ownerUserId === actor.actorUserId)

  const target =
    input.type === 'saved'
      ? rows.find((row) => row.id === input.id && !displayOf(row).pinOf)
      : undefined
  if (input.type === 'saved' && !target) return { error: NOT_FOUND }

  if (target && target.ownerUserId === actor.actorUserId) {
    const updated = await projects.savedViews.update(
      orgId,
      target.id,
      { display: { view: displayOf(target).view, pinned: input.pinned } },
      actor
    )
    return { error: updated.error }
  }

  const key =
    input.type === 'report'
      ? input.key
      : String((target!.filters as { key?: unknown }).key)
  const records = mine.filter((row) => {
    const { pinOf } = displayOf(row)
    return input.type === 'saved'
      ? pinOf?.type === 'saved' && pinOf.id === input.id
      : pinOf?.type === 'report' &&
          (row.filters as { key?: unknown }).key === key
  })

  if (!input.pinned) {
    for (const row of records) {
      const removed = await projects.savedViews.delete(orgId, row.id, actor)
      if (removed.error) return { error: removed.error }
    }
    return { error: null }
  }
  if (records.length > 0) return { error: null }

  const name = target?.name ?? projectsReportRegistry.get(key)?.name
  if (!name) return { error: NOT_FOUND }
  const created = await projects.savedViews.create(
    orgId,
    {
      subjectType: 'report',
      scopeType: 'tenant',
      name,
      filters: { key },
      display: {
        view: target ? displayOf(target).view : 'table',
        pinned: true,
        pinOf:
          input.type === 'saved'
            ? { type: 'saved', id: input.id }
            : { type: 'report' },
      },
    },
    actor
  )
  return { error: created.error }
}
