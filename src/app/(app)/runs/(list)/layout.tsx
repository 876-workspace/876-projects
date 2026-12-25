import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function RunsLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.runs" basePath="/runs">
      {children}
    </PlanningListLayout>
  )
}
