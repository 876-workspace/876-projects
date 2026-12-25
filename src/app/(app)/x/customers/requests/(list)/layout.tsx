import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function ClientRequestsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <CustomerListLayout
      resource="projects.client-requests"
      basePath="/x/customers/requests"
    >
      {children}
    </CustomerListLayout>
  )
}
