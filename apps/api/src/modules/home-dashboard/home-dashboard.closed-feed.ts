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

export function rollUpClosedIssues(newestFirst: readonly Close[]): Row[] {
  const rows: Row[] = []
  for (const { issue, actor, project } of newestFirst) {
    const last = rows.at(-1)
    const previous = last?.issues.at(-1)
    const key = actorKey(actor)
    if (
      last &&
      previous &&
      key &&
      project &&
      project.id === last.project?.id &&
      key === actorKey(last.actor) &&
      previous.completedAt - issue.completedAt <= 3600
    ) {
      last.kind = 'group'
      last.issues.push(issue)
      last.count += 1
    } else {
      if (rows.length === 5) break
      rows.push({
        kind: 'issue',
        actor,
        project,
        completedAt: issue.completedAt,
        count: 1,
        issues: [issue],
      })
    }
  }
  return rows
}
