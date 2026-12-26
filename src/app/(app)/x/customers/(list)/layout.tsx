import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function CustomersLayout({ children }: { children: ReactNode }) {
  return (
    <CustomerListLayout resource="projects.customers" basePath="/x/customers">
      {children}
    </CustomerListLayout>
  )
}
