'use client'
import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { useLiveDelivery } from '../hooks/use-live-delivery'
import { LiveDeliverySection } from './live-delivery-section'

export function LiveDeliveryPage({
  initialScopes,
  generatedAt,
}: {
  initialScopes: ActiveDeliveryScope[]
  generatedAt: number
}) {
  const live = useLiveDelivery(initialScopes, generatedAt, true, true)
  return <LiveDeliverySection {...live} includeAttention />
}
