import { StatusDot } from '@/design-system/data/status-dot'

export function ClientVisibleBadge({
  clientVisible,
}: {
  clientVisible: boolean
}) {
  return clientVisible ? (
    <StatusDot tone="info">Client visible</StatusDot>
  ) : null
}
