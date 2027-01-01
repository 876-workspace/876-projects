import type { Metadata } from 'next'
import { WORK_HANDOFF_LIST_MAX } from '@876/projects/contracts'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { viewerProfile } from '@/lib/auth/viewer-profile'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { Page as PageContainer } from '@/design-system/layout/page'
import { AgentsPage } from '@/features/agents/agents-page'
import { handoffsClosedAfter } from '@/features/agents/handoffs/handoff-status'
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
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId, userId } = await requireProjectsContext()
  const generatedAt = serverTime()
  const [
    result,
    preferencesResult,
    fleetResult,
    handoffsResult,
    outsideResult,
    projectsResult,
  ] = await Promise.all([
    projects.agentSessions.list(orgId, {
      state: 'live',
      limit: 50,
    }),
    projects.preferences.list(orgId, {
      userId,
      keys: ['liveView.include'],
    }),
    projects.delivery.fleet.retrieve(orgId),
    projects.delivery.workHandoffs.list(orgId, {
      state: 'all',
      closedAfter: handoffsClosedAfter(generatedAt),
      limit: WORK_HANDOFF_LIST_MAX,
    }),
    projects.delivery.workHandoffs.listOutside(orgId),
    projects.projects.list(orgId, { limit: 100 }),
  ])
  const liveViewPref = preferencesResult.data?.preferences.find(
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
        generatedAt={generatedAt}
        liveViewInclude={liveViewInclude}
        initialFleet={fleetResult.data ?? null}
        viewer={await viewerProfile(userId)}
        projectNames={Object.fromEntries(
          (projectsResult.data?.data ?? []).map(({ id, name }) => [id, name])
        )}
        initialHandoffs={{
          handoffs: handoffsResult.data?.data ?? [],
          error: Boolean(handoffsResult.error),
          canManage: canAccess(access, 'delivery.manage'),
        }}
        initialOutside={{
          pullRequests: outsideResult.data?.data ?? [],
          error: Boolean(outsideResult.error),
          canIdentify: canAccess(access, 'projects.edit'),
        }}
      />
    </PageContainer>
  )
}
