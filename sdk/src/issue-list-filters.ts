import { z } from 'zod'
import { ISSUE_PRIORITIES, WORK_KINDS, type ListIssuesQuery } from './types.js'
import type { ViewGroup, ViewFilterNode } from './views/types/view.js'

const text = z.string().trim().min(1)
const many = (description: string) =>
  z
    .union([text, z.array(text).min(1)])
    .optional()
    .describe(description)
const instant = z.union([z.number().int().nonnegative(), text]).optional()

export const issueListFilters = z.object({
  type: many('Issue type key, name or ID.'),
  status: many(
    'Filter by configured workflow-state key, name or ID. Call projects_read resource workflow_state action list for choices.'
  ),
  priority: many('Priority: urgent, high, medium, low or none.'),
  workKind: many('Work kind or none.'),
  label: many('Label name, ID or none.'),
  assignee: many('Assignee user ID, me or none.'),
  creator: many('Creator user ID or me.'),
  team: many('Team key, name or ID.'),
  goal: many('Goal key, name, ID or none.'),
  cycle: many('Cycle name, number, ID, active or none.'),
  release: many('Release name, ID or none.'),
  parent: many('Parent Issue identifier, ID or none.'),
  state: many('Open, backlog, unstarted, started, completed or canceled.'),
  createdSince: instant.describe(
    'Created since Unix seconds, ISO date or duration such as -P7D or -PT2H.'
  ),
  updatedSince: instant.describe(
    'Updated since Unix seconds, ISO date or duration such as -P7D or -PT2H.'
  ),
  completedSince: instant.describe(
    'Completed since Unix seconds, ISO date or duration such as -P7D or -PT2H.'
  ),
  dueBefore: instant.describe(
    'Due before Unix seconds, ISO date or duration such as -P7D or -PT2H.'
  ),
  blocked: z.boolean().optional().describe('Has an unresolved blocker.'),
  claimed: z.boolean().optional().describe('Has a live agent claim.'),
  view: text.optional().describe('Standard or saved Issue view ID or name.'),
})

const open = ['backlog', 'unstarted', 'started']
const dates = {
  createdSince: 'createdAt',
  updatedSince: 'updatedAt',
  completedSince: 'completedAt',
  dueBefore: 'dueDate',
}
const nullable = new Set([
  'assignee',
  'label',
  'goal',
  'cycle',
  'release',
  'parent',
  'workKind',
])
const choices: Record<string, readonly string[]> = {
  state: ['open', ...open, 'completed', 'canceled'],
  priority: ISSUE_PRIORITIES,
  workKind: WORK_KINDS,
}

export function issueFilterError(
  field: string,
  value: string,
  options: readonly string[]
) {
  const normalize = (s: string) => s.toLowerCase().replace(/[-_ ]/g, '')
  const near = options.find((option) => normalize(option) === normalize(value))
  const valid = options.length ? ` Valid values: ${options.join(', ')}.` : ''
  return new Error(
    `Unknown ${field} "${value}".${near ? ' Did you mean ' + near + '?' : ''}${valid}`
  )
}

function dateValue(value: string | number, now: number) {
  const raw = String(value)
  const duration = /^-P(\d+)([DW])$/.exec(raw)
  if (duration)
    return now - Number(duration[1]) * (duration[2] === 'W' ? 604800 : 86400)
  const timeDuration = /^-PT(\d+)([HM])$/.exec(raw)
  if (timeDuration)
    return (
      now -
      Number(timeDuration[1]) * (timeDuration[2] === 'H' ? 3600 : 60)
    )
  if (/^\d+$/.test(raw)) return Number(raw)
  if (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\d(?:T.*)?$/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
    return Math.floor(Date.parse(value) / 1000)
  throw new Error(
    'Expected Unix seconds, an ISO date or a duration such as -P7D or -PT2H.'
  )
}

export function issueListQuery(
  input: z.infer<typeof issueListFilters>,
  now = Math.floor(Date.now() / 1000)
): ListIssuesQuery {
  const query: ListIssuesQuery = {}
  const conditions: ViewFilterNode[] = []
  for (const [key, raw] of Object.entries(issueListFilters.parse(input))) {
    if (raw === undefined) continue
    if (key === 'view') {
      query.view = String(raw)
      continue
    }
    if (key === 'claimed') {
      query.claimed = Boolean(raw)
      continue
    }
    if (key === 'blocked') {
      conditions.push({ field: key, operator: 'is', value: Boolean(raw) })
      continue
    }
    if (key in dates) {
      const before = key === 'dueBefore'
      const seconds = dateValue(String(raw), now)
      const value = new Date((seconds - (before ? 0 : 1)) * 1000).toISOString()
      conditions.push({
        field: dates[key as keyof typeof dates],
        operator: before ? 'before' : 'after',
        value,
      })
      continue
    }
    const field = key === 'state' ? 'category' : key
    const values = Array.isArray(raw) ? raw : [String(raw)]
    const alternatives: ViewFilterNode[] = []
    const terms: string[] = []
    for (const value of values) {
      if (nullable.has(key) && value === 'none')
        alternatives.push({ field, operator: 'is-empty' })
      else if ((key === 'assignee' || key === 'creator') && value === 'me')
        alternatives.push({ field, operator: 'has-any', value: 'current-user' })
      else if (key === 'state' && value === 'open') terms.push(...open)
      else {
        const allowed = choices[key]
        if (allowed && !allowed.includes(value))
          throw issueFilterError(key, value, allowed)
        terms.push(value)
      }
    }
    if (terms.length)
      alternatives.push({
        field,
        operator: choices[key] ? 'is-any-of' : 'has-any',
        value: terms,
      })
    conditions.push(
      alternatives.length === 1
        ? alternatives[0]!
        : { logic: 'or', conditions: alternatives }
    )
  }
  if (conditions.length) {
    // A saved view the caller named keeps its own conditions beside these.
    if (query.view) query.keepViewFilter = true
    else query.view = 'system:all'
    query.filter = { logic: 'and', conditions } satisfies ViewGroup
  }
  return query
}
