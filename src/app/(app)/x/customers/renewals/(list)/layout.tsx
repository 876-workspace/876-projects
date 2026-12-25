import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function RenewalsLayout({ children }: { children: ReactNode }) {
  return (
    <CustomerListLayout
      resource="projects.renewals"
      basePath="/x/customers/renewals"
    >
      {children}
    </CustomerListLayout>
  )
}
