/**
 * Copies the older saved views into `projects_list_views` and moves view
 * preference keys. It deletes nothing and is safe to run again.
 *
 *   pnpm exec tsx scripts/copy-list-views.ts           # dry run
 *   pnpm exec tsx scripts/copy-list-views.ts --apply
 */
import { copyListViews } from '../src/modules/list-views/copy-saved-views.js'
import { prisma } from '../src/db/index.js'

const apply = process.argv.slice(2).includes('--apply')

try {
  const report = await copyListViews({ apply })
  console.log(apply ? 'Applied.' : 'Dry run. Nothing was written.')
  console.table(report.subjects)
  for (const row of report.unconvertible)
    console.log(`Not converted: ${row.subjectType} ${row.id}: ${row.reason}`)
  console.log(
    `Preference records ${apply ? 'updated' : 'to update'}: ${report.preferences}`
  )
} finally {
  await prisma.$disconnect()
}
