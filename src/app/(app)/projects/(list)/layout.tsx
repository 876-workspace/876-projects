import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function ProjectsLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout resource="projects.projects" basePath="/projects">
      {children}
    </PlanningListLayout>
  )
}
