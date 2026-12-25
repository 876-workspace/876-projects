/**
 * Which pages under a record's layout are the record itself. Forms (edit,
 * clone) and records nested inside it (a project's plan) keep their own page.
 */
export type RecordKind =
  | 'issue'
  | 'project'
  | 'goal'
  | 'initiative'
  | 'plan'
  | 'run'
  | 'cycle'
  | 'team'

const TABS: Record<Exclude<RecordKind, 'project'>, readonly string[]> = {
  issue: ['discussion', 'activity', 'files', 'runs'],
  goal: [],
  initiative: [],
  plan: ['phases', 'work'],
  run: [],
  cycle: [],
  team: [],
}

/** A project's tabs. Their record pages are one level deeper. */
const PROJECT_SECTIONS = [
  'activity',
  'clients',
  'code',
  'context',
  'decisions',
  'docs',
  'finance',
  'gantt',
  'glossary',
  'issues',
  'plans',
  'posts',
  'releases',
  'review',
  'runs',
  'settings',
  'software',
  'time',
  'updates',
  'verification',
]

/** `segments` below the record's layout; route groups are ignored. */
export function isRecordTab(
  kind: RecordKind,
  segments: readonly string[]
): boolean {
  const path = segments.filter((segment) => !segment.startsWith('('))
  const [first, second, ...rest] = path
  if (first === undefined) return true
  if (kind !== 'project')
    return second === undefined && TABS[kind].includes(first)

  // Custom modules and the hosted ones are tabs of their own.
  if (first === 'x') return second !== undefined
  if (first === 'm')
    return (
      second !== undefined &&
      (rest.length === 0 || (rest.length === 1 && rest[0] === 'views'))
    )
  if (!PROJECT_SECTIONS.includes(first)) return false
  if (second === undefined) return true
  if (rest.length > 0)
    return (
      first === 'issues' && second === 'task-lists' && rest.join() === 'views'
    )
  // A list's Manage views page, and the task lists beside the issues.
  return second === 'views' || (first === 'issues' && second === 'task-lists')
}
