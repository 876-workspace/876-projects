/**
 * Layouts of Home and the project overview. A layout is an ordered list of
 * tiles: the screen's own sections, custom-module widgets and the insights of
 * `dashboards.ts`. A person has their own; an organization may set the default.
 * The catalog here says what each tile needs, so the API and the app agree.
 */
import { z } from 'zod'

import {
  dashboardTileProblem,
  dashboardTileShapeSchema,
  insightSpec,
  INSIGHT_SPECS,
  type InsightKey,
  type InsightSize,
} from './dashboards.js'

export const LAYOUT_SURFACES = ['home', 'project-overview'] as const
export type LayoutSurface = (typeof LAYOUT_SURFACES)[number]

export const LAYOUT_TILE_LIMIT = 40

/** Stands for the project being viewed, since one layout serves them all. */
export const CURRENT_PROJECT_ID = 'current'

export const MODULE_WIDGET_KEY = 'module-widget'
export const MODULE_WIDGET_KINDS = [
  'record-count',
  'status-breakdown',
  'recent-records',
] as const
export type ModuleWidgetKind = (typeof MODULE_WIDGET_KINDS)[number]

/** Both must hold: the permission and every module. */
export type TileRequirement = {
  permission?: string
  modules?: readonly string[]
}

export type LayoutSectionSpec = {
  key: string
  name: string
  description: string
  surface: LayoutSurface
  defaultSize: InsightSize
  sizes: readonly InsightSize[]
  requires: TileRequirement
}

const ISSUES = { permission: 'issues.view', modules: ['issues'] } as const
const PROJECTS = { permission: 'projects.view', modules: ['projects'] } as const
const DELIVERY = { permission: 'delivery.view', modules: ['delivery'] } as const
const OPEN: TileRequirement = {}

export const SURFACE_REQUIREMENTS: Record<LayoutSurface, TileRequirement> = {
  home: { permission: 'dashboard.view' },
  'project-overview': PROJECTS,
}

function section(
  surface: LayoutSurface,
  key: string,
  name: string,
  description: string,
  defaultSize: InsightSize,
  requires: TileRequirement,
  sizes: readonly InsightSize[] = ['compact', 'standard', 'wide']
): LayoutSectionSpec {
  return { surface, key, name, description, defaultSize, requires, sizes }
}

/** In the order of each screen's built-in layout. */
export const LAYOUT_SECTIONS: readonly LayoutSectionSpec[] = [
  section(
    'home',
    'home-headline',
    'Headline numbers',
    'Your open and due work, and the agents running now.',
    'wide',
    OPEN,
    ['wide']
  ),
  section(
    'home',
    'home-agents',
    'Agents',
    'Agent sessions working right now.',
    'standard',
    DELIVERY
  ),
  section(
    'home',
    'home-my-work',
    'My work',
    'The Issues assigned to you and your agents.',
    'compact',
    ISSUES
  ),
  section(
    'home',
    'home-projects',
    'Projects',
    'Active projects, busiest first.',
    'standard',
    PROJECTS
  ),
  section(
    'home',
    'home-recently-completed',
    'Recently completed',
    'Work finished in the last day or week.',
    'compact',
    ISSUES
  ),
  section(
    'project-overview',
    'project-progress',
    'Progress',
    'How much of the project is finished.',
    'standard',
    OPEN
  ),
  section(
    'project-overview',
    'project-readiness',
    'Readiness',
    'What the project still needs.',
    'compact',
    OPEN
  ),
  section(
    'project-overview',
    'project-numbers',
    'Headline numbers',
    'Open, blocked, overdue and completed work.',
    'wide',
    OPEN,
    ['standard', 'wide']
  ),
  section(
    'project-overview',
    'project-scope-chart',
    'Scope over time',
    'Scope and completed work over the last 30 days.',
    'standard',
    ISSUES
  ),
  section(
    'project-overview',
    'project-resources',
    'Resources',
    'Pinned links and records.',
    'compact',
    OPEN
  ),
  section(
    'project-overview',
    'project-attention',
    'Needs attention',
    'Health, blocked work and failures.',
    'standard',
    OPEN
  ),
  section(
    'project-overview',
    'project-next-issues',
    'Unblocks the most work',
    'Ready Issues that unblock the most other work.',
    'compact',
    ISSUES
  ),
  section(
    'project-overview',
    'project-active-work',
    'Active work',
    'Issues being worked on.',
    'standard',
    ISSUES
  ),
  section(
    'project-overview',
    'project-activity',
    'Activity',
    'Recent changes to the project.',
    'compact',
    OPEN
  ),
  section(
    'project-overview',
    'project-delivery',
    'Delivery',
    'Runs and verification.',
    'wide',
    DELIVERY
  ),
  section(
    'project-overview',
    'project-updates',
    'Updates',
    'The latest status updates.',
    'wide',
    OPEN
  ),
]

const MODULE_WIDGET_SPEC: LayoutSectionSpec = section(
  'home',
  MODULE_WIDGET_KEY,
  'Module widget',
  'Records of a custom module.',
  'compact',
  { permission: 'projects.view', modules: ['custom-data'] },
  ['compact', 'wide']
)

/** The section or widget spec of a tile key; `undefined` for insights. */
export function layoutSection(key: string): LayoutSectionSpec | undefined {
  return key === MODULE_WIDGET_KEY
    ? MODULE_WIDGET_SPEC
    : LAYOUT_SECTIONS.find((spec) => spec.key === key)
}

export const INSIGHT_REQUIREMENTS: Record<InsightKey, TileRequirement> = {
  'open-issues': ISSUES,
  'in-progress-issues': ISSUES,
  'blocked-issues': ISSUES,
  'overdue-issues': ISSUES,
  'due-soon-issues': ISSUES,
  'completed-issues': ISSUES,
  'cycle-time': ISSUES,
  'lead-time': ISSUES,
  'reopen-rate': ISSUES,
  'project-progress': {
    permission: 'projects.view',
    modules: ['projects', 'issues'],
  },
  'scope-change': ISSUES,
  'projects-at-risk': PROJECTS,
  'running-agents': DELIVERY,
  'failed-executions': DELIVERY,
  'confirmed-workers': DELIVERY,
  'queued-requests': DELIVERY,
  'agent-success-rate': DELIVERY,
  'free-worker-slots': DELIVERY,
  'quota-remaining': DELIVERY,
  'ai-usage': DELIVERY,
  'assigned-work': ISSUES,
  'next-issues': ISSUES,
  'upcoming-events': { modules: ['calendar'] },
}

const moduleWidgetSchema = z.strictObject({
  moduleId: z.string().trim().min(1).max(200),
  kind: z.enum(MODULE_WIDGET_KINDS),
  title: z.string().trim().min(1).max(120).optional(),
})

export const layoutTileSchema = dashboardTileShapeSchema.extend({
  widget: moduleWidgetSchema.optional(),
})
export type LayoutTile = z.infer<typeof layoutTileSchema>

/** Whether a key may appear on a surface at all. */
export function fitsSurface(key: string, surface: LayoutSurface): boolean {
  const own = layoutSection(key)
  if (own) return own.surface === surface
  const insight = insightSpec(key)
  if (!insight) return false
  return surface === 'home' || insight.scopes.includes('project')
}

/** Why the catalog refuses a tile on a surface, or `null` when it accepts it. */
export function layoutTileProblem(
  surface: LayoutSurface,
  tile: LayoutTile
): string | null {
  if (!fitsSurface(tile.insightKey, surface))
    return `There is no tile "${tile.insightKey}" here.`
  if ((tile.insightKey === MODULE_WIDGET_KEY) !== (tile.widget !== undefined))
    return 'Only a module widget names a module.'
  const own = layoutSection(tile.insightKey)
  if (own) {
    if (!own.sizes.includes(tile.size))
      return `"${own.name}" has no ${tile.size} size.`
    return tile.period ? `"${own.name}" does not take a period.` : null
  }
  if (
    surface === 'project-overview' &&
    !(tile.scope.type === 'project' && tile.scope.id === CURRENT_PROJECT_ID)
  )
    return 'A tile on a project shows that project.'
  return dashboardTileProblem(tile)
}

export type TileViewer = {
  permissions: readonly string[]
  modules: readonly string[]
}

export function meetsRequirement(
  requirement: TileRequirement,
  viewer: TileViewer
): boolean {
  return (
    (!requirement.permission ||
      viewer.permissions.includes(requirement.permission)) &&
    (requirement.modules ?? []).every((key) => viewer.modules.includes(key))
  )
}

/** What a tile key needs; `null` for a key the catalog does not know. */
export function tileRequirement(key: string): TileRequirement | null {
  return (
    layoutSection(key)?.requires ??
    (INSIGHT_REQUIREMENTS as Partial<Record<string, TileRequirement>>)[key] ??
    null
  )
}

/** The keys a viewer may add to a surface. */
export function availableTileKeys(
  surface: LayoutSurface,
  viewer: TileViewer
): string[] {
  return [
    ...LAYOUT_SECTIONS.map((spec) => spec.key),
    MODULE_WIDGET_KEY,
    ...INSIGHT_SPECS.map((spec) => spec.key),
  ].filter((key) => {
    const requirement = tileRequirement(key)
    return (
      fitsSurface(key, surface) &&
      requirement !== null &&
      meetsRequirement(requirement, viewer)
    )
  })
}

/** The built-in layout of a surface. */
export function defaultLayout(surface: LayoutSurface): LayoutTile[] {
  return LAYOUT_SECTIONS.filter((spec) => spec.surface === surface).map(
    (spec) => ({
      id: spec.key,
      insightKey: spec.key,
      scope:
        surface === 'home'
          ? { type: 'user' as const }
          : { type: 'project' as const, id: CURRENT_PROJECT_ID },
      size: spec.defaultSize,
    })
  )
}

export const LAYOUT_TARGETS = ['personal', 'organization'] as const
export type LayoutTarget = (typeof LAYOUT_TARGETS)[number]

export const layoutTilesSchema = z
  .array(layoutTileSchema)
  .max(LAYOUT_TILE_LIMIT)
  .refine(
    (tiles) => new Set(tiles.map((tile) => tile.id)).size === tiles.length,
    'Each tile needs its own id.'
  )

export const saveDashboardLayoutSchema = z.strictObject({
  tiles: layoutTilesSchema,
  target: z.enum(LAYOUT_TARGETS),
})
export type SaveDashboardLayout = z.infer<typeof saveDashboardLayoutSchema>

export const dashboardLayoutSchema = z.object({
  object: z.literal('projects.dashboard-layout'),
  surface: z.enum(LAYOUT_SURFACES),
  /** Whose layout `tiles` is. */
  source: z.enum(['personal', 'organization', 'default']),
  /** The saved tiles this viewer is allowed to see, in order. */
  tiles: z.array(layoutTileSchema),
  /** The tile keys this viewer may add. */
  available: z.array(z.string()),
  canSetOrganizationDefault: z.boolean(),
})
export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>
