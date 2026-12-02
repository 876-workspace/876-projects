import { projects } from '@/lib/clients/projects'
import { AgentsPage } from '@/features/agents/agents-page'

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
