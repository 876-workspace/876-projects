import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function ProjectUpdatesLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <PlanningListLayout resource="projects.updates" basePath="/project-updates">
      {children}
    </PlanningListLayout>
  )
}
