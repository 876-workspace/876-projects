import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PortalInvoicesData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'
import { PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Client portal invoices' }

type Props = { params: Promise<{ projectId: string }> }

export default async function PortalInvoicesPage({ params }: Props) {
  const { projectId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>Invoices</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <PortalInvoicesData access={access} projectId={decoded} />
      </Suspense>
    </div>
  )
}
