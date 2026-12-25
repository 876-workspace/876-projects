import type { ReactNode } from 'react'

import { CustomerListLayout } from '@/features/lists/customer-list-layout'

export default function EngagementsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <CustomerListLayout
      resource="projects.engagements"
      basePath="/x/customers/engagements"
    >
      {children}
    </CustomerListLayout>
  )
}
