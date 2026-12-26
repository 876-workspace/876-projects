import 'server-only'

import { projects } from '@/lib/clients/projects'

import { usageIsTracked } from '../work-usage-data'
import { UsageHistory } from './usage-history'
import { RANK_BY, type HistoryView } from './usage-history-query'

/** Asks for the usage of a view and of the range before it: two requests. */
export async function UsageHistoryData({
  orgId,
  view,
  canEditSettings,
  canOpenReports,
}: {
  orgId: string
  view: HistoryView
  canEditSettings: boolean
  canOpenReports: boolean
}) {
  const scope = view.projectId ? { projectId: view.projectId } : {}
  const [current, previous, tracked, projectList] = await Promise.all([
    projects.delivery.usage
      .summary(orgId, {
        ...scope,
        since: view.since,
        until: view.until,
        groupBy: 'day',
        splitBy: view.breakdown,
        rankBy: RANK_BY[view.measure],
      })
      .catch(() => null),
    projects.delivery.usage
      .summary(orgId, { ...scope, ...view.previous, groupBy: 'day' })
      .catch(() => null),
    usageIsTracked(orgId, null),
    projects.projects.list(orgId, { limit: 100 }).catch(() => null),
  ])
  return (
    <UsageHistory
      view={view}
      usage={
        current?.data
          ? {
              total: current.data.total,
              groups: current.data.groups,
              splitGroups: current.data.splitGroups ?? [],
            }
          : null
      }
      previous={previous?.data?.total ?? null}
      tracked={tracked}
      projects={(projectList?.data?.data ?? []).map(({ id, name }) => ({
        id,
        name,
      }))}
      canEditSettings={canEditSettings}
      canOpenReports={canOpenReports}
    />
  )
}
