import type { HomeRecentWork } from '@876/projects/contracts'

/** Use tracked Issue summaries, or already-authorized diff paths for loose sessions. */
export function recentWorkDescription(
  work: Pick<
    HomeRecentWork,
    'issueIdentifier' | 'issueSummary' | 'changedPaths'
  >
): string | null {
  if (work.issueIdentifier !== null) return work.issueSummary
  const paths = work.changedPaths.slice(0, 2)
  return paths.length ? paths.join(' · ') : null
}
