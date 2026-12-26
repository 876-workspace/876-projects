import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function ReviewLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.reviews" basePath="/review">
      {children}
    </PlanningListLayout>
  )
}
