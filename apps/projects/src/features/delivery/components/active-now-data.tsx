import { ActiveRefresh } from './active-refresh'

import { projects } from '@/lib/clients/projects'

export async function ActiveNowData({
  orgId,
  limit = 5,
}: {
  orgId: string
  limit?: number
}) {
  const result = await projects.delivery.active.list(orgId, {
    limit,
    liveOnly: false,
  })

  return <ActiveRefresh key={orgId} initialResult={result} limit={limit} />
}
