import { DashboardView } from './dashboard-view'
import { loadScopeOptions, loadTileData } from './load'
import type { Dashboard } from './model'

/** Loads what a dashboard's tiles show and draws it. */
export async function DashboardData({
  orgId,
  userId,
  dashboard,
  editable = false,
}: {
  orgId: string
  userId: string
  dashboard: Dashboard
  editable?: boolean
}) {
  const [data, options] = await Promise.all([
    loadTileData(orgId, userId, dashboard.tiles),
    loadScopeOptions(orgId, userId),
  ])
  return (
    <DashboardView
      key={dashboard.id}
      dashboard={dashboard}
      data={data}
      options={options}
      editable={editable}
    />
  )
}
