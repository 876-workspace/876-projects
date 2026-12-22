import type { RecentlyCompleted } from '@876/projects/contracts'

type Row = RecentlyCompleted['rows'][number]
type Close = {
  issue: Row['issues'][number]
  actor: Row['actor']
  project: Row['project']
}

function actorKey(actor: Row['actor']): string | null {
  if (!actor) return null
  if (actor.kind === 'person') return JSON.stringify([actor.kind, actor.userId])
  return JSON.stringify([
    actor.kind,
    actor.model.key,
    actor.harness?.key ?? null,
  ])
}

function compareNewest(a: Close['issue'], b: Close['issue']): number {
  if (a.completedAt !== b.completedAt) return b.completedAt - a.completedAt
  if (a.id === b.id) return 0
  return a.id < b.id ? 1 : -1
}

/** One row per closer and project, newest close first. */
export function rollUpClosedIssues(closes: readonly Close[]): Row[] {
  // Newest first with the SQL's tie-break, so the result ignores input order.
  const newestFirst = [...closes].sort((a, b) =>
    compareNewest(a.issue, b.issue)
  )
  const seen = new Set<string>()
  const groups = new Map<string, Row>()
  for (const { issue, actor, project } of newestFirst) {
    if (seen.has(issue.id)) continue
    seen.add(issue.id)
    const closer = actorKey(actor)
    const key =
      closer && project
        ? JSON.stringify([closer, project.id])
        : JSON.stringify([issue.id])
    const group = groups.get(key)
    if (group) {
      group.kind = 'group'
      group.issues.push(issue)
      group.count += 1
    } else {
      groups.set(key, {
        kind: 'issue',
        actor,
        project,
        completedAt: issue.completedAt,
        count: 1,
        issues: [issue],
      })
    }
  }
  // Groups are created at their newest close, so they are already in order.
  return [...groups.values()].slice(0, 5)
}
