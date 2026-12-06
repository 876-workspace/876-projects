import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import { projects } from '@/lib/clients/projects'
import { DeprecationBanner } from './deprecation-banner'

export async function DeprecationBannerData({
  orgId,
  className,
}: {
  orgId: string
  className?: string
}) {
  const result = await projects.delivery.catalog.deprecations(orgId)
  if (result.error || result.data.data.length === 0) return null

  return (
    <DeprecationBanner
      initialItems={result.data.data}
      nowSeconds={nowUnixSeconds()}
      className={className}
    />
  )
}
