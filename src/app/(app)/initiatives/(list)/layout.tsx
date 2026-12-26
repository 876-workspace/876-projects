import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function InitiativesLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <PlanningListLayout resource="projects.initiatives" basePath="/initiatives">
      {children}
    </PlanningListLayout>
  )
}
