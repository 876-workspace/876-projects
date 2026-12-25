import type { TimeEntry } from '@876/projects/shared/time/index'

import type { TimerState } from '@/types/time'

/** An Issue's entry names its project as the parent. */
const projectIdOf = ({ parentContextId, contextId }: TimeEntry) =>
  parentContextId ?? contextId ?? ''

export const IDLE_TIMER_LABEL = 'No timer running'

export function timerLabel(projectName: string | null | undefined): string {
  return projectName ? `Tracking ${projectName}` : 'Tracking another project'
}

export function toTimerState(
  entry: TimeEntry | null,
  projectNames: ReadonlyMap<string, string>
): TimerState {
  if (!entry) return { running: false, startedAt: null, label: IDLE_TIMER_LABEL }
  const projectId = projectIdOf(entry)
  return {
    running: true,
    startedAt: entry.startedAt,
    label: timerLabel(projectNames.get(projectId)),
  }
}
