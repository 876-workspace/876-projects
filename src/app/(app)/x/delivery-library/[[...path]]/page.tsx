import type { Metadata } from 'next'

import { resolveHostedPageProps } from '@/app-host/hosted-page-props'
import { Page } from '@/design-system/layout/page'
import { deliveryLibraryAccess } from '@/features/delivery-library/data/action-client'
import DeliveryLibraryOrgPage from '@/features/delivery-library/pages/delivery-library-org-page'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Delivery Library' }

export default async function DeliveryLibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess(deliveryLibraryAccess)
  const [{ path = [] }, props] = await Promise.all([
    params,
    resolveHostedPageProps(searchParams),
  ])
  return (
    <Page>
      <DeliveryLibraryOrgPage {...props} path={path} />
    </Page>
  )
}
