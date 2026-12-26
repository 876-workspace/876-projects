import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function AgreementsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <CustomerListLayout
      resource="projects.agreements"
      basePath="/x/customers/agreements"
    >
      {children}
    </CustomerListLayout>
  )
}
