import type { AppErrorValue } from '@876/ui/app-error'

import { remindersForTarget } from '@/features/projects/reminder-timing'
import { projects } from '@/lib/clients/projects'
import { RemindersPanel } from './reminders-panel'
import type { ReminderTarget } from '@/types/events'
import { RailSection } from '@876/projects-ui/issue-rail'

/**
 * The caller's reminders for one record.
 *
 * `reminders.list` is already scoped to the creator by the service, so this
 * only narrows the list to the record being viewed.
 */
export async function RemindersData({
  orgId,
  userId,
  target,
  title = 'Reminders',
  base = 'the due date',
  canEdit = true,
}: {
  orgId: string
  userId: string
  target: ReminderTarget
  title?: string
  base?: string
  canEdit?: boolean
}) {
  const result = await projects.reminders.list(orgId, userId)
  const loadError: AppErrorValue | null = result.error
  const reminders = remindersForTarget(result.data?.data ?? [], target)

  return (
    <RailSection
      title={title}
      summary={reminders.length ? `${reminders.length} set` : 'None'}
    >
      <RemindersPanel
        target={target}
        reminders={reminders}
        base={base}
        loadError={loadError}
        canEdit={canEdit}
      />
    </RailSection>
  )
}
