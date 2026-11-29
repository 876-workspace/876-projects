import type { TimeEntry } from '@876/projects/shared/time/index'

import { timeEntryProjectId } from './time-entry-rows.js'
import type { TimerState } from '@/types/time'

export const IDLE_TIMER_LABEL = 'No timer running'

export function timerLabel(projectName: string | null | undefined): string {
  return projectName ? `Tracking ${projectName}` : 'Tracking another project'
}

export function toTimerState(
  entry: TimeEntry | null,
  projectNames: ReadonlyMap<string, string>
): TimerState {
  if (!entry) return { running: false, startedAt: null, label: IDLE_TIMER_LABEL }
  const projectId = timeEntryProjectId(entry)
  return {
    running: true,
    startedAt: entry.startedAt,
    label: timerLabel(projectNames.get(projectId)),
  }
}
