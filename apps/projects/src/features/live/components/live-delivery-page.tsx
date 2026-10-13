'use client'
import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { useLiveDelivery } from '../hooks/use-live-delivery'
import { LiveDeliverySection } from './live-delivery-section'

export function LiveDeliveryPage({
  initialScopes,
  generatedAt,
  initialStatus = 'ok',
}: {
  initialScopes: ActiveDeliveryScope[]
  generatedAt: number | null
  initialStatus?: 'ok' | 'error'
}) {
  const live = useLiveDelivery(
    initialScopes,
    generatedAt,
    true,
    true,
    initialStatus
  )
  return <LiveDeliverySection {...live} includeAttention />
}
