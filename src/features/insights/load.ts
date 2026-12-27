import 'server-only'

import type { DashboardTile } from '@876/projects/contracts'
import type { MetricResult } from '@876/projects/metrics'
import {
  formatDate,
  formatDateTime,
} from '@876/projects/shared/core/lib/timestamps'

import { issuesHref } from '@/features/projects/issues/issue-links'
import { loadNextIssues } from '@/features/projects/load-next-issues'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import type { MyWorkResult, MyWorkScheduleResult } from '@/types/issues'
import { insightDefinition } from './catalog'
import {
  planMetricBatches,
  scopeKey,
  tileDataKey,
  type MetricBatch,
  type TileData,
} from './data'
import type { ScopeOptions } from './edit'
import { ownDashboards, type Dashboard } from './model'

const LIST_LIMIT = 5

/** Saved-view calls use the app's credential, so they name who is acting. */
export const dashboardActor = (userId: string) => ({
  actorUserId: userId,
  actorPermissions: [] as string[],
})

export async function loadDashboards(
  orgId: string,
  userId: string
): Promise<
  { data: Dashboard[]; error: null } | { data: null; error: string }
> {
  try {
    const result = await projects.savedViews.list(orgId, {
      subjectType: 'dashboard',
      ...dashboardActor(userId),
    })
    if (result.error) return { data: null, error: result.error.message }
    return { data: ownDashboards(result.data.data, userId), error: null }
  } catch {
    return { data: null, error: 'Dashboards could not be loaded' }
  }
}

/** The chosen Home dashboard; `null` means show the default Home. */
export async function loadHomeDashboard(
  orgId: string,
  userId: string
): Promise<Dashboard | null> {
  const dashboards = await loadDashboards(orgId, userId)
  return dashboards.data?.find((dashboard) => dashboard.home) ?? null
}

async function queryBatch(
  orgId: string,
  userId: string,
  batch: MetricBatch
): Promise<{ results: MetricResult[]; error: string | null }> {
  const { scope, requests } = batch
  try {
    const result = await projects.metrics.query(orgId, {
      scope:
        scope.type === 'organization'
          ? scope
          : scope.type === 'user'
            ? { type: 'user', id: userId }
            : scope,
      metrics: requests,
    })
    if (result.error)
      return { results: [], error: result.error.message || 'Metrics failed' }
    return { results: result.data.data, error: null }
  } catch {
    return { results: [], error: 'Metrics could not be loaded' }
  }
}

const failed = (message: string): TileData => ({
  kind: 'state',
  state: { kind: 'error', message },
})

const off = (reason: string): TileData => ({
  kind: 'state',
  state: { kind: 'unavailable', reason },
})

function assignedData(result: MyWorkResult): TileData {
  if (result.error) return failed(result.error.message)
  const { data } = result
  if (!data.modules.issues)
    return off('Issues are turned off for this organization.')
  if (data.sectionErrors.assigned)
    return failed(data.sectionErrors.assigned.message)
  const items = data.assigned.items.slice(0, LIST_LIMIT)
  return {
    kind: 'list',
    rows: items.map((issue) => ({
      key: issue.id,
      href: `/issues/${encodeURIComponent(issue.identifier)}`,
      title: `${issue.identifier} ${issue.title}`,
      meta:
        issue.dueDate === null ? undefined : `Due ${formatDate(issue.dueDate)}`,
    })),
    seeAllHref:
      data.assigned.totalCount > items.length
        ? issuesHref('mine')
        : undefined,
  }
}

function eventsData(result: MyWorkScheduleResult): TileData {
  if (result.error) return failed(result.error.message)
  const { data } = result
  if (!data.modules.calendar)
    return off('Calendar is turned off for this organization.')
  if (data.sectionErrors.upcomingEvents)
    return failed(data.sectionErrors.upcomingEvents.message)
  return {
    kind: 'list',
    rows: data.upcomingEvents.slice(0, LIST_LIMIT).map((event) => ({
      key: event.id,
      href: `/calendar/events/${encodeURIComponent(event.id)}`,
      title: event.title,
      meta: event.allDay
        ? formatDate(event.startsAt)
        : formatDateTime(event.startsAt),
    })),
  }
}

/** A read that rejects is a failed result, as a refused one is. */
function orFailed<T>(read: PromiseLike<T>): Promise<T> {
  return Promise.resolve(read).catch(
    () =>
      ({
        data: null,
        error: {
          code: 'projects/failed',
          message: 'My Work could not be loaded',
        },
      }) as T
  )
}

/**
 * Everything the tiles show: one metric batch per scope, one My Work read and
 * one suggestions read per scope. A failed read is that tile's state, never zero.
 */
export async function loadTileData(
  orgId: string,
  userId: string,
  tiles: readonly DashboardTile[]
): Promise<Record<string, TileData>> {
  const plan = planMetricBatches(
    tiles,
    (tile) => insightDefinition(tile.insightKey)?.requests(tile) ?? []
  )
  const batches = Promise.all(
    plan.batches.map((batch) => queryBatch(orgId, userId, batch))
  )

  let myWork: Promise<MyWorkResult> | null = null
  // Events come from another service, so only an events tile waits for it.
  let schedule: Promise<MyWorkScheduleResult> | null = null
  const suggestions = new Map<string, ReturnType<typeof loadNextIssues>>()
  const lists = tiles.flatMap((tile) => {
    const source = insightDefinition(tile.insightKey)?.source
    if (!source) return []
    const key = tileDataKey(tile)
    if (source === 'next-issues') {
      const { scope } = tile
      if (scope.type === 'organization' || scope.type === 'team') return []
      const id = scope.type === 'user' ? userId : scope.id
      const shared =
        suggestions.get(scopeKey(scope)) ??
        loadNextIssues(orgId, { scope: scope.type, id })
      suggestions.set(scopeKey(scope), shared)
      return [
        shared.then(
          (state) => [key, { kind: 'next-issues', state }] as const
        ),
      ]
    }
    if (source === 'assigned-work') {
      myWork ??= orFailed(projects.myWork.retrieve(orgId, userId))
      return [myWork.then((result) => [key, assignedData(result)] as const)]
    }
    schedule ??= orFailed(projects.myWork.retrieveSchedule(orgId, userId))
    return [schedule.then((result) => [key, eventsData(result)] as const)]
  })

  const [loaded, listEntries] = await Promise.all([
    batches,
    Promise.all(lists),
  ])
  const data: Record<string, TileData> = Object.fromEntries(listEntries)
  for (const [key, slots] of plan.slots) {
    const error = slots.map((slot) => loaded[slot.batch]!.error).find(Boolean)
    const results = slots.flatMap(
      (slot) => loaded[slot.batch]!.results[slot.index] ?? []
    )
    data[key] = error
      ? failed(error)
      : results.length < slots.length
        ? failed('Metric not returned')
        : { kind: 'metrics', results }
  }
  return data
}

/** Records a tile can be scoped to. A list that fails to load is left empty. */
export async function loadScopeOptions(
  orgId: string,
  userId: string
): Promise<ScopeOptions> {
  const named = (items: ReadonlyArray<{ id: string; name: string }>) =>
    items.map((item) => ({ value: item.id, label: item.name }))
  const safely = async <T,>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read()
    } catch {
      return null
    }
  }
  const [projectList, goalList, teamList] = await Promise.all([
    safely(() => projects.projects.list(orgId, { limit: 100 })),
    safely(() => projects.goals.listAll(orgId)),
    safely(async () => {
      const actorMembershipId = await resolveTeamActorMembershipId(
        orgId,
        userId
      )
      return actorMembershipId
        ? projects.teams.list(orgId, {}, { actorMembershipId })
        : null
    }),
  ])
  return {
    project: named(projectList?.data?.data ?? []),
    goal: named(goalList?.data?.data ?? []),
    team: named(teamList?.data?.data ?? []),
  }
}
