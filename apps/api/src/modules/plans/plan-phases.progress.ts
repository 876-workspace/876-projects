import type { PlanPhaseProgress } from '@876/projects'

/** Brief counts of a Phase; superseded Briefs are not part of the work left. */
export function countPhaseProgress(
  rows: readonly { status: string; count?: number }[]
): PlanPhaseProgress {
  let briefs = 0
  let completed = 0
  let failed = 0
  let open = 0
  for (const row of rows) {
    const n = row.count ?? 1
    briefs += n
    if (row.status === 'completed') completed += n
    else if (row.status === 'failed') failed += n
    else if (row.status !== 'superseded') open += n
  }
  return { briefs, completed, failed, open }
}
