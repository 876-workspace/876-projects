import { projects } from '@/lib/clients/projects'
import { AgentsPage } from '@/features/agents/agents-page'
import { Suspense } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/design-system/data/card'

export function ActiveNow({ orgId }: { orgId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Active now</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Suspense fallback={null}>
          <AgentSessionsData orgId={orgId} limit={5} />
        </Suspense>
      </CardContent>
    </Card>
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
