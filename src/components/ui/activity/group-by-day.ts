import type { ActivityEntry } from './types'
import { dayKey, formatDayHeading, type TimeContext } from './format-time'

export type ActivityDayGroup = {
  key: string
  heading: string
  entries: ActivityEntry[]
}

/** Entries arrive newest first; consecutive entries on the same calendar day share a group. */
export function groupByDay(
  entries: readonly ActivityEntry[],
  context: TimeContext
): ActivityDayGroup[] {
  const groups: ActivityDayGroup[] = []
  for (const entry of entries) {
    const ms = entry.occurredAt * 1000
    const key = dayKey(ms, context)
    const last = groups.at(-1)
    if (last?.key === key) {
      last.entries.push(entry)
    } else {
      groups.push({
        key,
        heading: formatDayHeading(ms, context),
        entries: [entry],
      })
    }
  }
  return groups
}
