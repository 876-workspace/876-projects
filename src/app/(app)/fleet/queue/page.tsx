import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { EMPTY_BOARD, EMPTY_FLEET } from '@/features/fleet/fleet-data'
import { QueuePage } from '@/features/fleet/queue-page'
import { AGENTS_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Fleet queue' }

function serverTime() {
  return Math.floor(Date.now() / 1000)
}

export default async function Page() {
  await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId } = await requireProjectsContext()
  const [boardResult, fleetResult, sessionsResult] = await Promise.all([
    projects.delivery.machines.executionBoard(orgId),
    projects.delivery.fleet.retrieve(orgId),
    projects.agentSessions.list(orgId, { state: 'all', limit: 100 }),
  ])
  return (
    <QueuePage
      initialBoard={boardResult.data ?? EMPTY_BOARD}
      initialFleet={fleetResult.data ?? EMPTY_FLEET}
      initialSessions={sessionsResult.data?.sessions ?? []}
      initialError={Boolean(boardResult.error)}
      generatedAt={serverTime()}
    />
  )
}
