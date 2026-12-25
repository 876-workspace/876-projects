import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function TimeApprovalsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <PlanningListLayout
      resource="projects.timesheets"
      basePath="/time/approvals"
    >
      {children}
    </PlanningListLayout>
  )
}
