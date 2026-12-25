import { DECISION_STATUS_LABELS } from '@876/projects/views'

import type { StatusTone } from '@/features/projects/status-tones'

export const decisionStatusLabel = (status: string): string =>
  Object.hasOwn(DECISION_STATUS_LABELS, status)
    ? DECISION_STATUS_LABELS[status as keyof typeof DECISION_STATUS_LABELS]
    : status

export function decisionStatusTone(status: string): StatusTone {
  return status === 'accepted' ? 'positive' : 'neutral'
}
