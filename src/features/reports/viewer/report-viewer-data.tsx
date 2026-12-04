import type { AccessContext } from '@876/projects/shared/core/access/index'
import {
  projectsMetricRegistry,
  resolveComparison,
  type MetricDefinition,
  type MetricQuery,
} from '@876/projects/metrics'
import type { ReportDefinition } from '@876/projects/reports'

import { loadHeadlineMetrics } from '@/features/projects/load-headline-metrics'
import { headlineMetric } from '@/features/projects/headline-metrics'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { reportUnavailableReason } from '../report-access'
import { loadReportViews } from '../saved/load'
import { isReportPinned, isSavedReportPinned } from '../saved/model'
import type { ViewerSaved } from '../saved/saved-report-actions'
import type { FilterOptions } from './filters'
import type { ScopeOptions } from './report-toolbar'
import {
  ReportViewer,
  type HeadlineMetric,
  type ViewerBody,
} from './report-viewer'
import {
  parseViewerState,
  runQueryOf,
  type SearchParams,
  type ViewerState,
} from './url-state'

type Actor = { actorMembershipId: string }

/** Picker choices. A list that fails to load only leaves its picker empty. */
async function loadOptions(
  orgId: string,
  definition: ReportDefinition,
  projectId: string | null,
  actor: Actor
): Promise<{ scope: ScopeOptions; filter: FilterOptions }> {
  const wantsProjects =
    definition.scopes.includes('project') ||
    definition.filters.some((filter) => filter.key === 'project')
  const wantsUnits =
    projectId !== null &&
    definition.filters.some((filter) => filter.key === 'release-unit')
  const [projectList, goalList, teamList, unitList] = await Promise.all([
    wantsProjects ? projects.projects.list(orgId, { limit: 100 }) : null,
    definition.scopes.includes('goal') ? projects.goals.listAll(orgId) : null,
    definition.scopes.includes('team')
      ? projects.teams.list(orgId, {}, actor)
      : null,
    wantsUnits ? projects.releaseUnits.list(orgId, projectId) : null,
  ])
  const named = (items: ReadonlyArray<{ id: string; name: string }>) =>
    items.map((item) => ({ value: item.id, label: item.name }))
  const projectOptions = named(projectList?.data?.data ?? [])
  return {
    scope: {
      project: projectOptions,
      goal: named(goalList?.data?.data ?? []),
      team: named(teamList?.data?.data ?? []),
    },
    filter: {
      ...(projectOptions.length ? { project: projectOptions } : {}),
      ...(unitList?.data
        ? {
            'release-unit': unitList.data.items.map((unit) => ({
              value: unit.id,
              label: unit.packageName || unit.tagPrefix,
            })),
          }
        : {}),
    },
  }
}

/**
 * The reconciled metrics for this view. Metrics take no report filters, so a
 * filtered view has none rather than figures that disagree with its table.
 */
async function loadMetrics(
  orgId: string,
  definition: ReportDefinition,
  state: ViewerState,
  period: { key: string; from: number; to: number } | null
): Promise<HeadlineMetric[]> {
  if (state.query.filters) return []
  const wanted = definition.reconciles.flatMap((key) => {
    const metric: MetricDefinition | undefined = projectsMetricRegistry.get(key)
    if (!metric || !metric.scopes.includes(state.query.scope.type)) return []
    if (metric.temporal !== 'snapshot' && !period) return []
    return [metric]
  })
  if (wanted.length === 0) return []
  const requests: MetricQuery['metrics'] = wanted.map((metric) => {
    if (metric.temporal === 'snapshot' || !period) return { key: metric.key }
    const requested = state.query.period?.key ?? definition.period.default
    const key = requested ?? 'custom'
    return {
      key: metric.key,
      window:
        key === 'custom'
          ? { kind: 'period', period: key, from: period.from, to: period.to }
          : { kind: 'period', period: key },
      ...(state.compare && metric.comparison
        ? { compare: 'previous-period' as const }
        : {}),
    }
  })
  const loaded = await loadHeadlineMetrics(orgId, {
    scope: state.query.scope,
    metrics: requests,
  })
  return wanted.map((metric) => ({
    result: headlineMetric(loaded, metric.key),
    label: metric.name,
    direction: metric.direction,
  }))
}

async function loadBody(
  orgId: string,
  definition: ReportDefinition,
  state: ViewerState,
  actor: Actor
): Promise<ViewerBody> {
  const run = await projects.reports.run(orgId, runQueryOf(state), actor)
  if (run.error) return { kind: 'error', message: run.error.message, state }
  const result = run.data
  const period = result.context.period

  const loadPrevious = async () => {
    if (!state.compare || !period) return null
    const window = resolveComparison({
      period: period.key,
      window: { from: period.from, to: period.to },
      mode: 'previous-period',
      timezone: result.context.timezone,
      now: result.report.generatedAt,
    })
    const { cursor: _cursor, ...query } = runQueryOf(state)
    const previous = await projects.reports.run(
      orgId,
      { ...query, period: { key: 'custom', ...window } },
      actor
    )
    return previous.error
      ? { error: previous.error.message }
      : { result: previous.data }
  }

  const [previous, metrics] = await Promise.all([
    loadPrevious(),
    loadMetrics(orgId, definition, state, period),
  ])
  return { kind: 'ready', state, result, previous, metrics }
}

/** The saved report the URL names, and whether what is on screen is pinned. */
async function loadSaved(
  orgId: string,
  userId: string,
  access: AccessContext,
  definition: ReportDefinition,
  savedId: string | null
): Promise<ViewerSaved> {
  const canShare = canAccess(access, 'projects.edit')
  const views = await loadReportViews(orgId, userId, access)
  if (views.error !== null)
    return { report: null, pinned: false, canShare, problem: views.error }
  const report =
    views.data.saved.find(
      (entry) => entry.id === savedId && entry.key === definition.key
    ) ?? null
  return {
    report,
    pinned: report
      ? isSavedReportPinned(views.data, report.id)
      : isReportPinned(views.data, definition.key),
    canShare,
    problem:
      savedId && !report ? 'That saved report is no longer available.' : null,
  }
}

export async function ReportViewerData({
  orgId,
  userId,
  access,
  definition,
  searchParams,
}: {
  orgId: string
  userId: string
  access: AccessContext
  definition: ReportDefinition
  searchParams: SearchParams
}) {
  const show = (body: ViewerBody) => (
    <ReportViewer definition={definition} body={body} />
  )
  const reason = reportUnavailableReason(access, definition)
  if (reason) return show({ kind: 'unavailable', reason })

  const parsed = parseViewerState(definition, searchParams)
  // A broken link still opens when it names a saved report, to offer its query.
  if (parsed.kind === 'invalid' && !searchParams.saved) return show(parsed)
  const state = parsed.kind === 'ready' ? parsed.state : null
  // A user scope may only name the signed-in user.
  if (state?.query.scope.type === 'user' && state.query.scope.id !== userId)
    return show({
      kind: 'unavailable',
      reason: "You can't read another person's report.",
    })

  const failed = (message: string) =>
    show(
      state
        ? { kind: 'error', message, state }
        : { kind: 'unavailable', reason: message }
    )
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return failed('Your organization Membership could not be verified.')
  const actor = { actorMembershipId }

  const available = await projects.reports.definitions(orgId, actor)
  if (available.error) return failed(available.error.message)
  if (!available.data.data.some((entry) => entry.key === definition.key))
    return show({
      kind: 'unavailable',
      reason: 'This report is not available to this organization.',
    })

  const scope = state?.query.scope
  const savedId =
    typeof searchParams.saved === 'string' ? searchParams.saved : null
  const [options, body, saved] = await Promise.all([
    loadOptions(
      orgId,
      definition,
      scope?.type === 'project' ? scope.id : null,
      actor
    ),
    state
      ? loadBody(orgId, definition, state, actor)
      : parsed.kind === 'invalid'
        ? Promise.resolve<ViewerBody>(parsed)
        : Promise.resolve<ViewerBody>({ kind: 'needs-scope' }),
    loadSaved(orgId, userId, access, definition, savedId),
  ])
  return (
    <ReportViewer
      definition={definition}
      body={body}
      scopeOptions={options.scope}
      filterOptions={options.filter}
      saved={saved}
    />
  )
}
