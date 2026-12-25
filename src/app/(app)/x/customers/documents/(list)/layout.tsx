import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function CustomerDocumentsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <CustomerListLayout
      resource="projects.customer-documents"
      basePath="/x/customers/documents"
    >
      {children}
    </CustomerListLayout>
  )
}
