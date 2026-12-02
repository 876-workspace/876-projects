import { Badge } from '@/design-system/primitives/badge'

export function ClientVisibleBadge({
  clientVisible,
}: {
  clientVisible: boolean
}) {
  return clientVisible ? (
    <Badge variant="dot" tone="info">
      Client visible
    </Badge>
  ) : null
}
