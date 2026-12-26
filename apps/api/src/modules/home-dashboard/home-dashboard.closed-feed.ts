import type { RecentlyCompleted } from '@876/projects/contracts'
import type { ClosingPerson } from './home-dashboard.closed-feed-actors.js'
import type { ClosedFeedData } from './home-dashboard.closed-feed.repository.js'

type Row = RecentlyCompleted['rows'][number]
type Rollup = Extract<Row, { type: 'rollup' }>
type Attribution = Row['attribution']

export type CompletedClose = {
  issue: Rollup['issues'][number]
  project: Row['project']
  goal: Rollup['goal']
  team: Attribution['team']
  /** The person who closed it; null when an agent did or nobody resolved. */
  person: ClosingPerson | null
  /** The person who started the closing execution's Run. */
  runCreator: ClosingPerson | null
  model: Attribution['models'][number] | null
}

const ROLLUP_SIZE = 3
const ROLLUP_ISSUES = 10
const ROW_LIMIT = 5
const RESERVED_HIGHLIGHTS = 2
const ATTRIBUTION_LIMIT = 3

function compareNewest(
  a: CompletedClose['issue'],
  b: CompletedClose['issue']
): number {
  if (a.completedAt !== b.completedAt) return b.completedAt - a.completedAt
  if (a.id === b.id) return 0
  return a.id < b.id ? 1 : -1
}

function groupKey({ issue, goal, project }: CompletedClose): string {
  if (goal) return `goal:${goal.id}`
  if (project) return `project:${project.id}`
  return `issue:${issue.id}`
}

/** First occurrence wins, so newest-first input gives newest-first values. */
function distinct<T>(
  values: readonly (T | null)[],
  keyOf: (value: T) => string
): T[] {
  const found = new Map<string, T>()
  for (const value of values) {
    if (value === null) continue
    const key = keyOf(value)
    if (!found.has(key)) found.set(key, value)
  }
  return [...found.values()]
}

function attribute(closes: readonly CompletedClose[]): Attribution {
  const people = distinct(
    [
      ...closes.map((close) => close.person),
      ...closes.map((close) => close.runCreator),
    ],
    (person) => person.userId
  )
  const models = distinct(
    closes.map((close) => close.model),
    (model) => model.key
  )
  const teams = distinct(
    closes.map((close) => close.team),
    (team) => team.id
  )
  const shared = teams.length === 1 && closes.every((close) => close.team)
  return {
    people: people.slice(0, ATTRIBUTION_LIMIT),
    peopleCount: people.length,
    models: models.slice(0, ATTRIBUTION_LIMIT),
    modelCount: models.length,
    team: shared ? teams[0]! : null,
    teamCount: teams.length,
  }
}

function issueRow(close: CompletedClose): Row {
  return {
    type: 'issue',
    key: `issue:${close.issue.id}`,
    project: close.project,
    completedAt: close.issue.completedAt,
    attribution: attribute([close]),
    issue: close.issue,
  }
}

/** Newest first; the key breaks ties so the order ignores input order. */
export function compareNewestRow(a: Row, b: Row): number {
  return (
    b.completedAt - a.completedAt ||
    (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  )
}

/**
 * Up to two goal or release rows take reserved places, the rest go to work
 * rows, and further highlights only fill places the work leaves empty. Both
 * inputs are newest first.
 */
export function selectRows(
  work: readonly Row[],
  highlights: readonly Row[]
): Row[] {
  const lead = highlights.slice(0, RESERVED_HIGHLIGHTS)
  const body = work.slice(0, ROW_LIMIT - lead.length)
  const spare = highlights.slice(
    RESERVED_HIGHLIGHTS,
    RESERVED_HIGHLIGHTS + ROW_LIMIT - lead.length - body.length
  )
  return [...lead, ...body, ...spare].sort(compareNewestRow)
}

/** A completed goal, with the faces and models of its issues' closes. */
export function goalRow(
  goal: {
    ref: Rollup['goal'] & object
    completedAt: number
    project: Row['project']
    team: Attribution['team']
  },
  closes: readonly CompletedClose[]
): Row {
  const newestFirst = [...closes].sort((a, b) =>
    compareNewest(a.issue, b.issue)
  )
  return {
    type: 'goal',
    // Not the rollup's key: finishing a goal is a new row on the card.
    key: `goal-completed:${goal.ref.id}`,
    project: goal.project,
    completedAt: goal.completedAt,
    attribution: {
      ...attribute(newestFirst),
      team: goal.team,
      teamCount: goal.team ? 1 : 0,
    },
    goal: goal.ref,
    issueCount: newestFirst.length,
  }
}

export function releaseRow(release: {
  id: string
  name: string
  version: string
  completedAt: number
  project: Row['project']
  person: ClosingPerson | null
}): Row {
  return {
    type: 'release',
    key: `release:${release.id}`,
    project: release.project,
    completedAt: release.completedAt,
    attribution: {
      people: release.person ? [release.person] : [],
      peopleCount: release.person ? 1 : 0,
      models: [],
      modelCount: 0,
      team: null,
      teamCount: 0,
    },
    releaseId: release.id,
    name: release.name,
    version: release.version,
  }
}

/**
 * The card's rows. A goal row stands in for that goal's issues and rollup, but
 * only when the card shows it; any other goal keeps them as work rows.
 */
export function composeCompletedRows(
  closes: readonly CompletedClose[],
  highlights: readonly Row[]
): Row[] {
  const newestHighlights = [...highlights].sort(compareNewestRow)
  let absorbed = new Set<string>()
  // Absorbing a goal only frees places, so shown goals only grow until stable.
  for (;;) {
    const rows = selectRows(
      rollUpCompletedIssues(
        closes.filter((close) => !close.goal || !absorbed.has(close.goal.id))
      ),
      newestHighlights
    )
    const shown = new Set(
      rows.flatMap((row) => (row.type === 'goal' ? [row.goal.id] : []))
    )
    if (shown.size === absorbed.size) return rows
    absorbed = shown
  }
}

/**
 * One row per goal, else project, else issue. Fewer than three closes stay as
 * their own issue rows. Who and what closed them is attribution, never the key.
 */
export function rollUpCompletedIssues(
  closes: readonly CompletedClose[]
): Row[] {
  // Newest first with the SQL's tie-break, so the result ignores input order.
  const newestFirst = [...closes].sort((a, b) =>
    compareNewest(a.issue, b.issue)
  )
  const seen = new Set<string>()
  const groups = new Map<string, CompletedClose[]>()
  for (const close of newestFirst) {
    if (seen.has(close.issue.id)) continue
    seen.add(close.issue.id)
    const key = groupKey(close)
    const group = groups.get(key)
    if (group) group.push(close)
    else groups.set(key, [close])
  }

  const rows: Row[] = []
  for (const [key, group] of groups) {
    if (group.length < ROLLUP_SIZE) {
      rows.push(...group.map(issueRow))
      continue
    }
    const newest = group[0]!
    rows.push({
      type: 'rollup',
      key,
      project: newest.project,
      completedAt: newest.issue.completedAt,
      attribution: attribute(group),
      goal: newest.goal,
      count: group.length,
      issues: group.slice(0, ROLLUP_ISSUES).map((close) => close.issue),
    })
  }
  return rows.sort(compareNewestRow).slice(0, ROW_LIMIT)
}

/** The closes of a longer read that are newer than `since`, counted again. */
export function closedSince(
  { issues }: ClosedFeedData,
  since: number
): ClosedFeedData {
  const rows = issues.filter((row) => row.completedAt > since)
  return {
    counts: {
      issues: rows.length,
      agents: rows.filter((row) => row.closedByAgent).length,
      people: rows.filter((row) => row.personId !== null).length,
    },
    issues: rows,
  }
}
