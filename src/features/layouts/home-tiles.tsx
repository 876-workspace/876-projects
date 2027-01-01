import { MODULE_WIDGET_KEY, type LayoutTile } from '@876/projects/contracts'
import type {
  AgentSession,
  CompletedScope,
  HomeDashboard,
  RecentlyCompleted,
} from '@876/projects/contracts'
import type { ReactNode } from 'react'

import { FailureNotice } from '@/design-system/data/failure-notice'
import {
  ActiveProjects,
  AgentsSection,
  HomeHeadline,
  HomeRecentlyCompleted,
  MyWorkSection,
} from '@/features/home/home-dashboard'
import { LiveAgentsSeed, type AgentsSeed } from '@/features/home/live-agents'
import { viewerProfile } from '@/lib/auth/viewer-profile'
import { loadScopeOptions } from '@/features/insights/load'
import { loadHeadlineMetrics } from '@/features/projects/load-headline-metrics'
import {
  toWidgetViews,
  widgetDataFor,
} from '@/lib/custom-modules/record-form-helpers'
import {
  hasModuleAccess,
  callerRoleKeys,
} from '@/lib/custom-modules/module-access'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import { projects } from '@/lib/clients/projects'

import { InsightTileData } from './insight-tile-data'
import { ProjectsDashboardWidget } from './module-widget'
import { slotKey } from './slot-key'
import { TileBoundary } from './tile-boundary'

/** Runs a read once, the first time a tile asks for it. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () => (pending ??= read())
}

export type HomeReads = ReturnType<typeof createHomeReads>

/** The reads Home tiles share, so two tiles never ask twice. */
export function createHomeReads({
  orgId,
  userId,
  permissions,
  completedScope,
  canViewDelivery,
}: {
  orgId: string
  userId: string
  permissions: readonly string[]
  completedScope: CompletedScope | undefined
  /** Delivery access with the agents feature on. */
  canViewDelivery: boolean
}) {
  const roleKeys = callerRoleKeys(permissions)
  const customData = once(async () => serviceWithRoleKeys(roleKeys))
  const dashboard = once(async () => {
    const result = await projects.homeDashboard.retrieve(orgId, {
      assigneeUserId: userId,
      completedScope,
    })
    // A forged or outdated ?completed= falls back to the viewer's default view.
    return completedScope &&
      result.error?.code === 'projects/invalid-issue-filter'
      ? projects.homeDashboard.retrieve(orgId, { assigneeUserId: userId })
      : result
  })
  const sessions = once(
    async (): Promise<{ data: AgentSession[]; failed: boolean }> => {
      if (!canViewDelivery) return { data: [], failed: false }
      try {
        const result = await projects.agentSessions.list(orgId, {
          state: 'live',
          limit: 5,
        })
        return {
          data: result.data?.sessions ?? [],
          failed: Boolean(result.error),
        }
      } catch {
        return { data: [], failed: true }
      }
    }
  )
  const seed = once(async (): Promise<AgentsSeed> => {
    const [live, home] = await Promise.all([sessions(), dashboard()])
    return {
      sessions: live.data,
      generatedAt: home.data?.generatedAt ?? null,
      status: live.failed ? 'error' : 'ok',
    }
  })
  const modules = once(async () => {
    const client = await customData()
    const result = await client.customModules.listModules(orgId)
    if (result.error) return { data: null, error: result.error }
    return {
      data: result.data.data.filter((module) =>
        hasModuleAccess(module.restrictedToRoleKeys, roleKeys)
      ),
      error: null,
    }
  })
  const scopes = once(() => loadScopeOptions(orgId, userId))
  return {
    /** When the server began this page's reads. A refresh gives a new value. */
    startedAt: Date.now(),
    orgId,
    userId,
    canViewDelivery,
    customData,
    dashboard,
    seed,
    modules,
    scopes,
  }
}

/** Starts the shared live poll once the first read is in. */
export async function HomeLiveSeed({ reads }: { reads: HomeReads }) {
  // It sits outside every tile boundary, so it must not throw.
  const seed = await reads.seed().catch(() => null)
  return seed ? <LiveAgentsSeed seed={seed} /> : null
}

async function HeadlineData({ reads }: { reads: HomeReads }) {
  const [user, organization] = await Promise.all([
    loadHeadlineMetrics(reads.orgId, {
      scope: { type: 'user', id: reads.userId },
      metrics: [
        { key: 'issues-open' },
        { key: 'issues-in-progress' },
        { key: 'issues-blocked' },
        { key: 'issues-overdue' },
        { key: 'issues-due-soon' },
      ],
    }),
    loadHeadlineMetrics(reads.orgId, {
      scope: { type: 'organization' },
      metrics: [{ key: 'executions-running' }, { key: 'executions-queued' }],
    }),
  ])
  return <HomeHeadline metrics={{ user, organization }} />
}

async function MyWorkData({ reads }: { reads: HomeReads }) {
  const myWork = await projects.myWork.retrieve(reads.orgId, reads.userId)
  return <MyWorkSection myWork={myWork} />
}

async function AgentsData({ reads }: { reads: HomeReads }) {
  const [seed, home, fleet] = await Promise.all([
    reads.seed(),
    reads.dashboard(),
    // Only names the machines, so the cards show without it.
    reads.canViewDelivery
      ? projects.delivery.fleet.retrieve(reads.orgId).catch(() => null)
      : null,
  ])
  return (
    <AgentsSection
      canViewDelivery={reads.canViewDelivery}
      seed={seed}
      projects={home.data?.projects ?? []}
      viewer={await viewerProfile(reads.userId)}
      fleet={fleet?.data ?? null}
    />
  )
}

async function ProjectsData({ reads }: { reads: HomeReads }) {
  const [seed, home] = await Promise.all([reads.seed(), reads.dashboard()])
  if (home.error)
    return (
      <FailureNotice label="Projects could not be loaded" error={home.error} />
    )
  return <ActiveProjects seed={seed} projects={home.data.projects} />
}

const nothingCompleted = (
  scope: CompletedScope | undefined
): RecentlyCompleted => ({
  scope: scope ?? 'everyone',
  scopes: [],
  windowSeconds: 86400,
  counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
  rows: [],
})

async function CompletedData({
  reads,
  completedScope,
}: {
  reads: HomeReads
  completedScope: CompletedScope | undefined
}) {
  const [seed, home] = await Promise.all([reads.seed(), reads.dashboard()])
  if (home.error)
    return (
      <FailureNotice
        label="Recently completed could not be loaded"
        error={home.error}
      />
    )
  const snapshot: HomeDashboard = home.data
  return (
    <HomeRecentlyCompleted
      seed={seed}
      initial={snapshot.recentlyCompleted ?? nothingCompleted(completedScope)}
    />
  )
}

async function ModuleWidgetData({
  reads,
  tile,
}: {
  reads: HomeReads
  tile: LayoutTile
}) {
  const widget = tile.widget!
  const [client, modules] = await Promise.all([
    reads.customData(),
    reads.modules(),
  ])
  if (modules.error)
    return (
      <FailureNotice label="Widget could not be loaded" error={modules.error} />
    )
  const owner = modules.data.find((entry) => entry.id === widget.moduleId)
  if (!owner) return null
  const [view] = toWidgetViews(
    [
      {
        id: tile.id,
        kind: widget.kind,
        moduleId: widget.moduleId,
        config: { title: widget.title },
        position: 0,
      },
    ],
    new Map([[owner.id, owner.pluralName]])
  )
  const recent =
    widget.kind === 'recent-records'
      ? await client.customModules.listRecords(reads.orgId, owner.id, {
          limit: 5,
        })
      : null
  const report = recent
    ? null
    : await client.customModules.statusReport(reads.orgId, owner.id, {})
  const error = recent?.error ?? report?.error
  // A failed read is not a count of zero.
  if (error)
    return (
      <FailureNotice label={`${view!.title} is unavailable`} error={error} />
    )
  return (
    <ProjectsDashboardWidget
      widget={view!}
      data={widgetDataFor(view!, {
        total: report?.data?.total ?? 0,
        byStatus: (report?.data?.byStatus ?? []).map((row) => ({
          statusKey: row.key,
          label: row.label,
          count: row.count,
        })),
        recent: (recent?.data?.data ?? []).map((record) => ({
          id: record.id,
          title: record.title,
          statusKey: record.statusKey,
          updatedAt: record.updatedAt,
        })),
      })}
    />
  )
}

function homeTile(
  tile: LayoutTile,
  reads: HomeReads,
  completedScope: CompletedScope | undefined
): { name: string; content: ReactNode } {
  switch (tile.insightKey) {
    case 'home-headline':
      return {
        name: 'Headline numbers',
        content: <HeadlineData reads={reads} />,
      }
    case 'home-agents':
      return { name: 'Agents', content: <AgentsData reads={reads} /> }
    case 'home-my-work':
      return { name: 'My work', content: <MyWorkData reads={reads} /> }
    case 'home-projects':
      return { name: 'Projects', content: <ProjectsData reads={reads} /> }
    case 'home-recently-completed':
      return {
        name: 'Recently completed',
        content: (
          <CompletedData reads={reads} completedScope={completedScope} />
        ),
      }
    case MODULE_WIDGET_KEY:
      return {
        name: 'Widget',
        content: <ModuleWidgetData reads={reads} tile={tile} />,
      }
    default:
      return {
        name: 'Insight',
        content: (
          <InsightTileData
            orgId={reads.orgId}
            userId={reads.userId}
            tile={tile}
            // Only a tile on a record needs the record's name.
            options={
              'id' in tile.scope
                ? reads.scopes()
                : { project: [], goal: [], team: [] }
            }
          />
        ),
      }
  }
}

/** What each Home tile draws, each behind its own boundary. */
export function homeSlots(
  tiles: readonly LayoutTile[],
  reads: HomeReads,
  completedScope?: CompletedScope
): Record<string, ReactNode> {
  return Object.fromEntries(
    tiles.map((tile) => {
      const { name, content } = homeTile(tile, reads, completedScope)
      return [
        slotKey(tile),
        <TileBoundary key={slotKey(tile)} name={name}>
          {content}
        </TileBoundary>,
      ]
    })
  )
}
