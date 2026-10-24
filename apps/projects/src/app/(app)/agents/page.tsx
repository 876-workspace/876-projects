import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { AgentsPage } from '@/features/agents/agents-page'
import { LIVE_DELIVERY_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Agents' }
function serverTime() {
  return Math.floor(Date.now() / 1000)
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>
}) {
  const { session } = await searchParams
  await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: LIVE_DELIVERY_FLAG,
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.agentSessions.list(orgId, {
    state: 'live',
    limit: 50,
  })
  return (
    <div className="projects-page pb-20">
      <ProjectsPageHeader
        title="Agents"
        description="Follow agent sessions, workers and plan progress."
      />
      <AgentsPage
        initialSelectedId={session}
        initialSessions={result.data?.sessions ?? []}
        initialError={Boolean(result.error)}
        generatedAt={serverTime()}
      />
    </div>
  )
}
