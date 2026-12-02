import type { ReactNode } from 'react'
import { Page, PageHeader, PageTitle } from '@/design-system/layout/page'
import { FleetTabs } from '@/features/fleet/fleet-tabs'

export default function FleetLayout({ children }: { children: ReactNode }) {
  return (
    <Page className="pb-20">
      <PageHeader>
        <PageTitle>Fleet</PageTitle>
      </PageHeader>
      <FleetTabs />
      {children}
    </Page>
  )
}
