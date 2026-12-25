import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function ApprovalsLayout({ children }: { children: ReactNode }) {
  return (
    <CustomerListLayout
      resource="projects.approvals"
      basePath="/x/customers/approvals"
    >
      {children}
    </CustomerListLayout>
  )
}
