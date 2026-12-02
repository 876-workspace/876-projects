import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { EMPTY_BOARD } from '@/features/fleet/fleet-data'
import { QueuePage } from '@/features/fleet/queue-page'
import { AGENTS_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Fleet queue' }

export default async function Page() {
  await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.delivery.machines.executionBoard(orgId)
  return (
    <QueuePage
      initialBoard={result.data ?? EMPTY_BOARD}
      initialError={Boolean(result.error)}
      generatedAt={Math.floor(Date.now() / 1000)}
    />
  )
}
