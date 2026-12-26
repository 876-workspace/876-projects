import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function LabelsLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.labels" basePath="/labels">
      {children}
    </PlanningListLayout>
  )
}
