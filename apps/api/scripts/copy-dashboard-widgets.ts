/**
 * Copies the module widgets of the old Dashboard settings page into Home
 * layouts. It deletes nothing and is safe to run again.
 *
 *   pnpm exec tsx scripts/copy-dashboard-widgets.ts           # dry run
 *   pnpm exec tsx scripts/copy-dashboard-widgets.ts --apply
 */
import { copyDashboardWidgets } from '../src/modules/dashboard-layouts/copy-widgets.js'
import { prisma } from '../src/db/index.js'

const apply = process.argv.slice(2).includes('--apply')

try {
  const report = await copyDashboardWidgets({ apply })
  console.log(apply ? 'Applied.' : 'Dry run. Nothing was written.')
  console.log(`Widgets read: ${report.widgets}`)
  console.table(
    report.writes.map((write) => ({
      organization: write.organizationId,
      scope: write.scopeType,
      id: write.scopeId,
      tiles: write.tiles.length,
    }))
  )
  for (const row of report.skipped)
    console.log(`Not copied: ${row.widgetId}: ${row.reason}`)
} finally {
  await prisma.$disconnect()
}
