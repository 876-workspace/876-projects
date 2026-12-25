import type { ReactNode } from 'react'

import { PlanningListLayout } from '@/features/lists/planning-list-layout'

/** The cycles of one team. */
export default async function TeamCyclesLayout({
  params,
  children,
}: {
  params: Promise<{ teamId: string }>
  children: ReactNode
}) {
  const { teamId } = await params
  return (
    <PlanningListLayout
      resource="projects.cycles"
      basePath={`/teams/${encodeURIComponent(teamId)}/cycles`}
      scope={{ team: teamId }}
    >
      {children}
    </PlanningListLayout>
  )
}
