import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function TriageLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.triage" basePath="/triage">
      {children}
    </PlanningListLayout>
  )
}
