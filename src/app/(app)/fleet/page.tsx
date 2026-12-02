import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { FleetPage } from '@/features/fleet/fleet-page'
import { EMPTY_BOARD, EMPTY_FLEET } from '@/features/fleet/fleet-data'
import { AGENTS_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Fleet' }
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
  const [result, board] = await Promise.all([
    projects.delivery.fleet.retrieve(orgId),
    projects.delivery.machines.executionBoard(orgId),
  ])
  return (
    <FleetPage
      initialFleet={result.data ?? EMPTY_FLEET}
      initialBoard={board.data ?? EMPTY_BOARD}
      initialError={Boolean(result.error)}
      generatedAt={serverTime()}
    />
  )
}
