import { prisma } from '../../db/index.js'
import * as preferences from '../preferences/index.js'
import { planWidgetConversion } from './convert-widgets.js'
import { layoutKey, readStoredTiles } from './dashboard-layouts.store.js'

export async function copyDashboardWidgets({ apply }: { apply: boolean }) {
  const widgets = await prisma.dashboardWidget.findMany({
    include: { tenant: { select: { organizationId: true } } },
  })
  const layouts = await prisma.preferenceValue.findMany({
    where: { key: layoutKey('home') },
  })
  const plan = planWidgetConversion(
    widgets.map(({ tenant, ...widget }) => ({
      ...widget,
      organizationId: tenant.organizationId,
    })),
    layouts.map((row) => ({
      organizationId: row.organizationId,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      tiles: readStoredTiles(row.value),
    }))
  )
  if (apply)
    for (const write of plan.writes)
      await preferences.writeStored({
        organizationId: write.organizationId,
        key: layoutKey('home'),
        scopeType: write.scopeType,
        scopeId: write.scopeId,
        value: { tiles: write.tiles },
        actorUserId: null,
      })
  return { widgets: widgets.length, ...plan }
}
