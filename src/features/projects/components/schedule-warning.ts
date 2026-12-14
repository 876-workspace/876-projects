import type { Issue } from '@876/projects/contracts'
import { toast } from 'sonner'

export function showScheduleWarning(
  issue: Pick<Issue, 'scheduleWarning'> | null
) {
  if (issue?.scheduleWarning === 'dependency-date-conflict')
    toast.warning('Dates saved with a dependency conflict.')
}
