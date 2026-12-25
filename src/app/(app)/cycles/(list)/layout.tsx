import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function CyclesLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.cycles" basePath="/cycles">
      {children}
    </PlanningListLayout>
  )
}
