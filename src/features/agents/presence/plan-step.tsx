import type {
  TimelineItem,
  TimelineState,
} from '@/design-system/data/phase-timeline'
import { cn } from '@/lib/utils'
import type { PresenceTodoStatus } from './types'

export type PlanSubstep = { id: string; title: string; current: boolean }

/** Present-tense verb for an activity kind, shown beside the active step. */
const ACTIVITY_VERB: Record<string, string> = {
  reading: 'Reading',
  editing: 'Writing',
  running: 'Running',
  searching: 'Searching',
  delegating: 'Delegating',
  waiting: 'Waiting',
  thinking: 'Thinking',
}
export const activityVerb = (kind: string | null | undefined) =>
  (kind && ACTIVITY_VERB[kind]) || null

/**
 * Maps a todo status to a timeline state. A step marked in progress whose
 * workers have all ended is stopped, not active.
 */
export function todoTimelineState(
  status: PresenceTodoStatus,
  stopped = false
): TimelineState {
  if (status === 'completed') return 'completed'
  if (status === 'in-progress') return stopped ? 'stopped' : 'current'
  return 'upcoming'
}

/** Compact substeps for the active step. */
export function PlanSubsteps({ substeps }: { substeps: PlanSubstep[] }) {
  return (
    <ul aria-label="Current substeps" className="space-y-1">
      {substeps.map((sub) => (
        <li
          key={sub.id}
          aria-current={sub.current ? 'step' : undefined}
          className="flex min-w-0 items-center gap-2 text-xs"
        >
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              sub.current ? 'bg-info' : 'bg-fg-muted'
            )}
          />
          <span
            className={cn(
              'min-w-0 truncate',
              sub.current ? 'text-fg' : 'text-fg-muted'
            )}
          >
            {sub.title}
          </span>
        </li>
      ))}
    </ul>
  )
}

export type { TimelineItem }
