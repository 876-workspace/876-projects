import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function TeamsLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.teams" basePath="/settings/teams">
      {children}
    </PlanningListLayout>
  )
}
