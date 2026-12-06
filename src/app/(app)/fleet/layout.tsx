import type { ReactNode } from 'react'
import { DeprecationBanner } from '@/ai/catalog/deprecation-banner'
import { Page, PageHeader, PageTitle } from '@/design-system/layout/page'
import { FleetTabs } from '@/features/fleet/fleet-tabs'

export default function FleetLayout({ children }: { children: ReactNode }) {
  return (
    <Page className="pb-20">
      <PageHeader>
        <PageTitle>Fleet</PageTitle>
      </PageHeader>
      <DeprecationBanner className="mb-4" />
      <FleetTabs />
      {children}
    </Page>
  )
}
