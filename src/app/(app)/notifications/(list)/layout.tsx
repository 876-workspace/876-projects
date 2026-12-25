import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

export default function NotificationsLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <PlanningListLayout
      resource="projects.notifications"
      basePath="/notifications"
    >
      {children}
    </PlanningListLayout>
  )
}
