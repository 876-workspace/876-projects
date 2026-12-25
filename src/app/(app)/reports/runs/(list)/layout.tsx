import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function ExecutionReportsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <PlanningListLayout
      resource="projects.execution-reports"
      basePath="/reports/runs"
    >
      {children}
    </PlanningListLayout>
  )
}
