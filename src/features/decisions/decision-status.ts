import type { StatusTone } from '@/design-system/data/status-dot'

export const DECISION_STATUS_LABEL: Record<string, string> = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  superseded: 'Replaced',
}

export function decisionStatusLabel(status: string): string {
  return DECISION_STATUS_LABEL[status] ?? status
}

export function decisionStatusTone(status: string): StatusTone {
  return status === 'accepted' ? 'positive' : 'neutral'
}
