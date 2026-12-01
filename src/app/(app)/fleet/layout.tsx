import type { ReactNode } from 'react'
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { FleetTabs } from '@/features/fleet/fleet-tabs'

export default function FleetLayout({ children }: { children: ReactNode }) {
  return (
    <Page className="pb-20">
      <PageHeader>
        <PageTitle>Fleet</PageTitle>
        <PageDescription>
          Machines, account usage and the queue of work waiting to start.
        </PageDescription>
      </PageHeader>
      <FleetTabs />
      {children}
    </Page>
  )
}
