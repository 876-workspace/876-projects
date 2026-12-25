import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Page } from '@/design-system/layout/page'
import {
  CustomerRecordHeader,
  EngagementRecordHeader,
} from '@/features/customers/customers/customer-record-header'
import { CustomersTabs } from '@/features/customers/customers/customers-tabs'
import { recordViewer } from '@/lib/records/access'

/** Customers and engagements have a header; the other pages here don't. */
export default async function CustomersRecordLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ path: string[] }>
}) {
  const [{ path }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'customers', permission: 'projects.view' }),
  ])
  const [first, second] = path
  const header = !viewer ? null : path.length === 1 ? (
    <CustomerRecordHeader customerId={first!} />
  ) : path.length === 2 && first === 'engagements' ? (
    <EngagementRecordHeader engagementId={second!} />
  ) : null
  if (!header) return children

  return (
    <Page>
      <RecordDetail.Root key={path.join('/')}>
        <CustomersTabs />
        <Suspense fallback={<Skeleton className="h-20" />}>{header}</Suspense>
        <RecordDetail.Content>{children}</RecordDetail.Content>
      </RecordDetail.Root>
    </Page>
  )
}
