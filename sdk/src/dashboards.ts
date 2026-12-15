/**
 * Personal dashboards. A dashboard is a saved view with
 * `subjectType: 'dashboard'`: its display holds an ordered list of insight tiles
 * and whether it is the viewer's Home. The catalog here says which insights
 * exist and what each accepts; how a tile is drawn belongs to the app.
 */
import { z } from 'zod'

export const INSIGHT_SCOPE_TYPES = [
  'organization',
  'project',
  'goal',
  'team',
  'user',
] as const
export type InsightScopeType = (typeof INSIGHT_SCOPE_TYPES)[number]

export const INSIGHT_SIZES = ['compact', 'standard', 'wide'] as const
export type InsightSize = (typeof INSIGHT_SIZES)[number]

export const INSIGHT_PERIODS = [
  'last-7-days',
  'last-30-days',
  'last-90-days',
  'this-month',
  'this-quarter',
] as const
export type InsightPeriod = (typeof INSIGHT_PERIODS)[number]

export const INSIGHT_CATEGORIES = [
  { key: 'work', label: 'Work' },
  { key: 'flow', label: 'Flow' },
  { key: 'projects', label: 'Projects' },
  { key: 'agents', label: 'Agent sessions' },
  { key: 'personal', label: 'My work' },
] as const
export type InsightCategory = (typeof INSIGHT_CATEGORIES)[number]['key']

export type InsightSpec = {
  key: string
  name: string
  description: string
  category: InsightCategory
  /** The first scope is the one a new tile starts with. */
  scopes: readonly InsightScopeType[]
  defaultSize: InsightSize
  sizes: readonly InsightSize[]
  /** Left out for insights that describe the present moment. */
  periods?: readonly InsightPeriod[]
}

const WORK_SCOPES = ['user', 'organization', 'project', 'goal', 'team'] as const
const AGENT_SCOPES = ['organization', 'project', 'user'] as const
const ALL_SIZES = INSIGHT_SIZES
const LIST_SIZES = ['standard', 'wide'] as const
const number = {
  scopes: WORK_SCOPES,
  defaultSize: 'compact',
  sizes: ALL_SIZES,
} as const
const flow = {
  ...number,
  category: 'flow',
  periods: INSIGHT_PERIODS,
} as const
const list = {
  category: 'personal',
  defaultSize: 'standard',
  sizes: LIST_SIZES,
} as const

export const INSIGHT_SPECS = [
  {
    ...number,
    key: 'open-issues',
    name: 'Open Issues',
    description: 'Issues still waiting to be finished.',
    category: 'work',
  },
  {
    ...number,
    key: 'in-progress-issues',
    name: 'In progress',
    description: 'Issues someone has started and not yet finished.',
    category: 'work',
  },
  {
    ...number,
    key: 'blocked-issues',
    name: 'Blocked',
    description: 'Open Issues held up by unfinished work.',
    category: 'work',
  },
  {
    ...number,
    key: 'overdue-issues',
    name: 'Overdue',
    description: 'Open Issues past their due date.',
    category: 'work',
  },
  {
    ...number,
    key: 'due-soon-issues',
    name: 'Due this week',
    description: 'Open Issues due within the next 7 days.',
    category: 'work',
  },
  {
    ...flow,
    key: 'completed-issues',
    name: 'Completed',
    description: 'Issues finished in the period, with the change.',
  },
  {
    ...flow,
    key: 'cycle-time',
    name: 'Cycle time',
    description: 'How long finished Issues took from start to finish.',
  },
  {
    ...flow,
    key: 'lead-time',
    name: 'Lead time',
    description: 'How long finished Issues took from creation to finish.',
  },
  {
    ...flow,
    key: 'reopen-rate',
    name: 'Reopen rate',
    description: 'The share of finished Issues that were reopened.',
  },
  {
    key: 'project-progress',
    name: 'Project progress',
    description: 'How much of a Project is finished.',
    category: 'projects',
    scopes: ['project'],
    defaultSize: 'standard',
    sizes: ALL_SIZES,
  },
  {
    key: 'scope-change',
    name: 'Scope change',
    description: 'Issues that entered and left the scope.',
    category: 'projects',
    scopes: ['project', 'goal'],
    defaultSize: 'compact',
    sizes: ALL_SIZES,
    periods: INSIGHT_PERIODS,
  },
  {
    key: 'projects-at-risk',
    name: 'Projects at risk',
    description: 'Unfinished Projects at risk or off track.',
    category: 'projects',
    scopes: ['organization', 'team'],
    defaultSize: 'compact',
    sizes: ALL_SIZES,
  },
  {
    key: 'running-agents',
    name: 'Running agents',
    description: 'Agent sessions queued or working right now.',
    category: 'agents',
    scopes: AGENT_SCOPES,
    defaultSize: 'compact',
    sizes: ALL_SIZES,
  },
  {
    key: 'failed-executions',
    name: 'Failed agent sessions',
    description: 'Agent sessions that ended badly in the period.',
    category: 'agents',
    scopes: AGENT_SCOPES,
    defaultSize: 'compact',
    sizes: ALL_SIZES,
    periods: INSIGHT_PERIODS,
  },
  {
    key: 'confirmed-workers',
    name: 'Confirmed running workers',
    description: 'Workers the server has confirmed are running now.',
    category: 'agents',
    scopes: AGENT_SCOPES,
    defaultSize: 'compact',
    sizes: ALL_SIZES,
  },
  {
    key: 'queued-requests',
    name: 'Queued worker requests',
    description: 'Worker requests waiting for room to start.',
    category: 'agents',
    scopes: ['organization'],
    defaultSize: 'compact',
    sizes: ALL_SIZES,
  },
  {
    key: 'agent-success-rate',
    name: 'Agent session success rate',
    description: 'The share of finished agent sessions that completed.',
    category: 'agents',
    scopes: AGENT_SCOPES,
    defaultSize: 'compact',
    sizes: ALL_SIZES,
    periods: INSIGHT_PERIODS,
  },
  {
    key: 'free-worker-slots',
    name: 'Free worker slots',
    description: 'How many more workers the online machines can start.',
    category: 'agents',
    scopes: ['organization'],
    defaultSize: 'compact',
    sizes: ALL_SIZES,
  },
  {
    key: 'quota-remaining',
    name: 'Quota remaining',
    description: 'The least quota left on any account window.',
    category: 'agents',
    scopes: ['organization'],
    defaultSize: 'compact',
    sizes: ALL_SIZES,
  },
  {
    key: 'ai-usage',
    name: 'AI usage',
    description:
      "How much of each AI account's limits is used, and when they reset.",
    category: 'agents',
    scopes: ['organization'],
    defaultSize: 'standard',
    sizes: LIST_SIZES,
  },
  {
    ...list,
    key: 'assigned-work',
    name: 'My assigned work',
    description: 'The open Issues assigned to you.',
    scopes: ['user'],
  },
  {
    ...list,
    key: 'next-issues',
    name: 'Unblocks the most work',
    description: 'Ready Issues that unblock the most other work.',
    scopes: ['user', 'project', 'goal'],
  },
  {
    ...list,
    key: 'upcoming-events',
    name: 'Upcoming events',
    description: 'Your next calendar events.',
    scopes: ['user'],
  },
] as const satisfies readonly InsightSpec[]

export type InsightKey = (typeof INSIGHT_SPECS)[number]['key']

export function insightSpec(key: string): InsightSpec | undefined {
  return INSIGHT_SPECS.find((spec) => spec.key === key)
}

export const DASHBOARD_TILE_LIMIT = 24

const tileId = z.string().trim().min(1).max(64)
const scopeId = z.string().trim().min(1).max(200)

/** Organization and user (the viewer) take no id; the others name a record. */
export const dashboardScopeSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('organization') }),
  z.strictObject({ type: z.literal('user') }),
  z.strictObject({
    type: z.enum(['project', 'goal', 'team']),
    id: scopeId,
  }),
])
export type DashboardScope = z.infer<typeof dashboardScopeSchema>

/** The structure of a tile, before it is checked against the catalog. */
export const dashboardTileShapeSchema = z.strictObject({
  id: tileId,
  insightKey: z.string().min(1).max(60),
  scope: dashboardScopeSchema,
  period: z.enum(INSIGHT_PERIODS).optional(),
  size: z.enum(INSIGHT_SIZES),
})
export type DashboardTile = z.infer<typeof dashboardTileShapeSchema>

/** Why the catalog refuses a tile, or `null` when it accepts it. */
export function dashboardTileProblem(tile: DashboardTile): string | null {
  const spec = insightSpec(tile.insightKey)
  if (!spec) return `There is no insight "${tile.insightKey}".`
  if (!spec.scopes.includes(tile.scope.type))
    return `"${spec.name}" cannot be shown for a ${tile.scope.type} scope.`
  if (!spec.sizes.includes(tile.size))
    return `"${spec.name}" has no ${tile.size} size.`
  if (tile.period && !spec.periods?.includes(tile.period))
    return `"${spec.name}" does not take the period "${tile.period}".`
  return null
}

export const dashboardTileSchema = dashboardTileShapeSchema.superRefine(
  (tile, context) => {
    const problem = dashboardTileProblem(tile)
    if (problem) context.addIssue({ code: 'custom', message: problem })
  }
)

export const savedDashboardDisplayShapeSchema = z.strictObject({
  tiles: z.array(dashboardTileShapeSchema).max(DASHBOARD_TILE_LIMIT),
  home: z.boolean(),
})
export type SavedDashboardDisplay = z.infer<
  typeof savedDashboardDisplayShapeSchema
>

/** Strict validation for writes. */
export const savedDashboardDisplaySchema = z.strictObject({
  tiles: z
    .array(dashboardTileSchema)
    .max(DASHBOARD_TILE_LIMIT)
    .refine(
      (tiles) => new Set(tiles.map((tile) => tile.id)).size === tiles.length,
      'Each tile needs its own id.'
    ),
  home: z.boolean(),
})

/** A dashboard has no filters of its own; each tile carries its scope. */
export const savedDashboardFiltersSchema = z.strictObject({})

/**
 * Lenient reading of a stored display: keeps every tile that still validates and
 * names what was left out.
 */
export function readDashboardDisplay(input: unknown): {
  display: SavedDashboardDisplay
  dropped: string[]
} {
  const stored = (typeof input === 'object' && input !== null ? input : {}) as {
    tiles?: unknown
    home?: unknown
  }
  const dropped: string[] = []
  const seen = new Set<string>()
  const tiles: DashboardTile[] = []
  if (!Array.isArray(stored.tiles)) dropped.push('tiles')
  else
    for (const entry of stored.tiles) {
      const parsed = dashboardTileSchema.safeParse(entry)
      if (
        parsed.success &&
        !seen.has(parsed.data.id) &&
        tiles.length < DASHBOARD_TILE_LIMIT
      ) {
        seen.add(parsed.data.id)
        tiles.push(parsed.data)
      } else {
        const key = (entry as { insightKey?: unknown } | null)?.insightKey
        dropped.push(typeof key === 'string' ? `tile "${key}"` : 'a tile')
      }
    }
  return { display: { tiles, home: stored.home === true }, dropped }
}
