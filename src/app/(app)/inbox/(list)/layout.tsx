import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function InboxLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.captures" basePath="/inbox">
      {children}
    </PlanningListLayout>
  )
}
