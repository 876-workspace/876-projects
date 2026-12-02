import { projects } from '@/lib/clients/projects'
import { AgentsPage } from '@/features/agents/agents-page'
import { Suspense } from 'react'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

export function ActiveNow({ orgId }: { orgId: string }) {
  return (
    <ProjectsTableCard title="Active now">
      <Suspense fallback={null}>
        <AgentSessionsData orgId={orgId} limit={5} />
      </Suspense>
    </ProjectsTableCard>
  )
}

function serverTime() {
  return Math.floor(Date.now() / 1000)
}

export async function AgentSessionsData({
  orgId,
  limit = 5,
  showFilters = true,
}: {
  orgId: string
  limit?: number
  showFilters?: boolean
}) {
  const result = await projects.agentSessions.list(orgId, {
    state: 'live',
    limit,
  })
  const generatedAt = serverTime()
  return (
    <AgentsPage
      initialSessions={result.data?.sessions ?? []}
      initialError={Boolean(result.error)}
      generatedAt={generatedAt}
      showFilters={showFilters}
    />
  )
}
