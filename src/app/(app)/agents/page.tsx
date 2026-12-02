import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Page as PageContainer } from '@/design-system/layout/page'
import { AgentsPage } from '@/features/agents/agents-page'
import { AGENTS_FLAG } from '@/lib/features'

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
    feature: AGENTS_FLAG,
  })
  const { orgId, userId } = await requireProjectsContext()
  const [result, preferencesResult, fleetResult] = await Promise.all([
    projects.agentSessions.list(orgId, {
      state: 'live',
      limit: 50,
    }),
    projects.preferences.list(orgId, {
      userId,
      keys: ['liveView.include'],
    }),
    projects.delivery.fleet.retrieve(orgId),
  ])
  const liveViewPref = preferencesResult.data?.find(
    (item) => item.key === 'liveView.include'
  )
  const liveViewInclude = Array.isArray(liveViewPref?.value)
    ? (liveViewPref.value as string[])
    : undefined
  return (
    <PageContainer className="pb-20">
      <AgentsPage
        title="Agents"
        description="Follow agent sessions, workers and plan progress."
        initialSelectedId={session}
        initialSessions={result.data?.sessions ?? []}
        initialError={Boolean(result.error)}
        generatedAt={serverTime()}
        liveViewInclude={liveViewInclude}
        initialFleet={fleetResult.data ?? null}
        viewer={{ id: userId }}
      />
    </PageContainer>
  )
}
