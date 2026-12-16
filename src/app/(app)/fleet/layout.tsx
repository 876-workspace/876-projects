import type { ReactNode } from 'react'
import { DeprecationBanner } from '@/ai/catalog/deprecation-banner'
import { Page, PageHeader, PageTitle } from '@/design-system/layout/page'
import { FleetTabs } from '@/features/fleet/fleet-tabs'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export default async function FleetLayout({
  children,
}: {
  children: ReactNode
}) {
  const access = await requireAppAccess({})
  return (
    <Page className="pb-20">
      <PageHeader>
        <PageTitle>Fleet</PageTitle>
      </PageHeader>
      <DeprecationBanner className="mb-4" />
      <FleetTabs modules={access.modules ?? []} />
      {children}
    </Page>
  )
}
