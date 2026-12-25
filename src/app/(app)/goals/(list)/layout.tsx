import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function GoalsLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.goals" basePath="/goals">
      {children}
    </PlanningListLayout>
  )
}
