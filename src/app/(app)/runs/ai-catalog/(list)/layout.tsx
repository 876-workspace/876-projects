import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function AiCatalogLayout({ children }: { children: ReactNode }) {
  return (
    <PlanningListLayout
      resource="projects.ai-models"
      basePath="/runs/ai-catalog"
    >
      {children}
    </PlanningListLayout>
  )
}
