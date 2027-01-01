import { WORK_HANDOFF_LIST_MAX } from '@876/projects/contracts'

import { AgentsPage } from '@/features/agents/agents-page'
import { handoffsClosedAfter } from '@/features/agents/handoffs/handoff-status'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { viewerProfile } from '@/lib/auth/viewer-profile'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

/** The real live view, with the signed-in person's sessions. */
export async function LiveData({ now }: { now: number }) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId, userId } = await requireProjectsContext()
  const [sessions, fleet, handoffs, outside, list] = await Promise.all([
    projects.agentSessions.list(orgId, { state: 'live', limit: 50 }),
    projects.delivery.fleet.retrieve(orgId),
    projects.delivery.workHandoffs.list(orgId, {
      state: 'all',
      closedAfter: handoffsClosedAfter(now),
      limit: WORK_HANDOFF_LIST_MAX,
    }),
    projects.delivery.workHandoffs.listOutside(orgId),
    projects.projects.list(orgId, { limit: 100 }),
  ])
  return (
    <AgentsPage
      showFilters={false}
      initialSessions={sessions.data?.sessions ?? []}
      initialError={Boolean(sessions.error)}
      generatedAt={now}
      initialFleet={fleet.data ?? null}
      viewer={await viewerProfile(userId)}
      projectNames={Object.fromEntries(
        (list.data?.data ?? []).map(({ id, name }) => [id, name])
      )}
      initialHandoffs={{
        handoffs: handoffs.data?.data ?? [],
        error: Boolean(handoffs.error),
        canManage: canAccess(access, 'delivery.manage'),
      }}
      initialOutside={{
        pullRequests: outside.data?.data ?? [],
        error: Boolean(outside.error),
        canIdentify: canAccess(access, 'projects.edit'),
      }}
    />
  )
}
