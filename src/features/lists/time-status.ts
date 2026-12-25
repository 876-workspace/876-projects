import { TIME_STATUS_LABELS } from '@876/projects/views'

import type { StatusTone } from '@/features/projects/status-tones'

type TimeStatus = keyof typeof TIME_STATUS_LABELS
const TONES: Readonly<Record<TimeStatus, StatusTone>> = {
  draft: 'neutral',
  submitted: 'info',
  approved: 'positive',
  rejected: 'negative',
}

const isTimeStatus = (value: string): value is TimeStatus =>
  Object.hasOwn(TONES, value)

/** Where a time entry or timesheet stands; an unknown value reads as not sent. */
export const timeStatus = (value: string) => {
  const status = isTimeStatus(value) ? value : 'draft'
  return { label: TIME_STATUS_LABELS[status], tone: TONES[status] }
}
