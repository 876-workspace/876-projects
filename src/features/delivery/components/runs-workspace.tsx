'use client'

import { runsProjectLabel } from './runs-project-label'
import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { type AgentSession, type FleetStatus } from '@876/projects/contracts'

import { cn } from '@/lib/utils'
import {
  CheckIcon,
  ChevronsUpDown,
  DocumentTextIcon,
  EyeOff,
  RectangleGroup,
  Sparkles,
} from '@/components/ui/icons'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import {
  ListViewSwitcher,
  useStoredListView,
} from '@/design-system/data/list-view-switcher'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PageTitle } from '@/design-system/layout/page'
import { Checkbox } from '@/design-system/forms/checkbox'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  AgentSessionRow,
  agentSessionsQuery,
  type AgentFilters,
} from '@/features/agents/agents-page'
import { AgentCrew } from '@/features/agents/fleet/agent-crew'
import { AgentTrail } from '@/features/agents/fleet/agent-trail'
import { FleetFactsProvider } from '@/features/agents/fleet/fleet-facts'
import { groupSessionsByMachine } from '@/features/agents/fleet/group-by-machine'
import {
  groupSessionsByUser,
  type LiveViewScope,
} from '@/features/agents/fleet/group-by-user'
import { SessionFleetLine } from '@/features/agents/fleet/session-fleet-line'
import { SessionTimeline } from '@/features/agents/fleet/session-timeline'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import {
  isLiveSession,
  toPresenceExecution,
} from '@/features/agents/presence/adapter'
import { FleetBadge } from '@/features/fleet/fleet-badge'
import { fetchFleet, FLEET_REFRESH_MS } from '@/features/fleet/fleet-page'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

import { RunsGrid } from './runs-grid'
import {
  RUNS_GRID_COLUMNS,
  RUNS_GRID_GROUP_OPTIONS,
  RUNS_GRID_SORT_OPTIONS,
  buildRunsGridRows,
  type RunUsageTotals,
  type RunsGridColumnKey,
  type RunsGridGroupBy,
  type RunsGridSortKey,
} from './runs-grid-model'

const RUNS_POLL_INTERVAL = () => 30_000
const FLEET_POLL_INTERVAL = () => FLEET_REFRESH_MS
const RUNS_VIEW_OPTIONS = ['list', 'grid'] as const

const DEFAULT_HIDDEN_COLUMNS: readonly RunsGridColumnKey[] =
  RUNS_GRID_COLUMNS.filter((column) => !column.defaultVisible).map(
    (column) => column.key
  )

/** Built once at module scope: action icons travel through the phone registry. */
const RUNS_ACTIONS: readonly PageAction[] = [
  {
    id: 'runs.ai-catalog',
    kind: 'link',
    href: '/runs/ai-catalog',
    label: 'AI catalogue',
    icon: createElement(Sparkles, { 'aria-hidden': true }),
    placement: 'overflow',
  },
  {
    id: 'runs.reports',
    kind: 'link',
    href: '/reports/runs',
    label: 'Execution reports',
    icon: createElement(DocumentTextIcon, { 'aria-hidden': true }),
    placement: 'overflow',
  },
]

export type RunsProjectOption = {
  id: string
  name: string
}

export type RunsWorkspaceProps = {
  initialSessions: AgentSession[]
  initialError?: boolean
  generatedAt: number
  initialFleet?: FleetStatus | null
  projects?: readonly RunsProjectOption[]
  usageByRunId?: Readonly<Record<string, RunUsageTotals>>
  memberLabels?: Readonly<Record<string, string>>
  viewer?: { id: string; name?: string | null }
  children?: ReactNode
}

function SelectedSessionDetails({
  session,
  now,
}: {
  session: AgentSession
  now: number
}) {
  const owner = toPresenceExecution(session, now)
  return (
    <section aria-label="Selected agent session" className="space-y-4">
      <h2 className="text-fg font-medium">{owner.title}</h2>
      <SessionFleetLine execution={owner} now={now} />
      {session.note ? (
        <p className="text-fg-muted text-sm whitespace-pre-wrap">
          {session.note}
        </p>
      ) : null}
      {session.summary ? (
        <p className="text-fg-muted text-sm whitespace-pre-wrap">
          {session.summary}
        </p>
      ) : null}
      <AgentTrail
        tasks={session.tasks ?? []}
        activity={
          session.parentId
            ? (session.activity?.text ??
              session.runtimeSummary?.currentTool?.name ??
              session.note)
            : null
        }
      />
      <AgentCrew session={session} now={now} />
      <SessionTimeline executionId={session.id} />
    </section>
  )
}

/**
 * Unified `/runs` workspace with one Console `ResourceToolbar` controlling
 * list/grid switching (persisted in view preferences, no new query params),
 * filters, hide fields, grouping, and sorting.
 */
export function RunsWorkspace({
  initialSessions,
  initialError = false,
  generatedAt,
  initialFleet = null,
  projects = [],
  usageByRunId = {},
  memberLabels = {},
  viewer = { id: 'me' },
  children,
}: RunsWorkspaceProps) {
  const [view, setView, viewPending] = useStoredListView(
    'runs.layout',
    RUNS_VIEW_OPTIONS,
    'list'
  )
  const [filters, setFilters] = useState<AgentFilters>({
    state: 'live',
    harness: '',
    projectId: '',
  })
  const [hiddenColumns, setHiddenColumns] = useState<Set<RunsGridColumnKey>>(
    () => new Set(DEFAULT_HIDDEN_COLUMNS)
  )
  const [groupBy, setGroupBy] = useState<RunsGridGroupBy>('none')
  const [sortKey, setSortKey] = useState<RunsGridSortKey>('started-desc')
  const [scope, setScope] = useState<LiveViewScope>('me')
  const [groupByMachine, setGroupByMachine] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<AgentSession | null>(null)
  const [detailError, setDetailError] = useState(false)

  const query = agentSessionsQuery(filters)
  const fetchSnapshot = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<LiveSnapshotResult<AgentSession[]>> => {
      const response = await fetch(`/api/agent-sessions?${query}`, {
        signal,
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403)
        return { kind: 'auth', status: response.status }
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = await response.json()
      return {
        kind: 'ok',
        data: body.data.sessions,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    [query]
  )

  const live = useLiveSnapshot(
    initialSessions,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchSnapshot,
    RUNS_POLL_INTERVAL
  )

  const fleet = useLiveSnapshot(
    initialFleet,
    generatedAt,
    initialFleet ? 'ok' : 'error',
    true,
    fetchFleet,
    FLEET_POLL_INTERVAL
  )

  useEffect(() => {
    if (!selectedId) return
    const controller = new AbortController()
    fetch(`/api/agent-sessions/${encodeURIComponent(selectedId)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => {
        if (!response.ok) throw new Error('Session unavailable')
        return response.json()
      })
      .then((body) => {
        if (!controller.signal.aborted) {
          setDetail(body.data)
          setDetailError(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetailError(true)
      })
    return () => controller.abort()
  }, [selectedId, live.data])

  const projectNames = useMemo(() => {
    const map: Record<string, string> = {}
    for (const project of projects) map[project.id] = project.name
    return map
  }, [projects])

  const roots = useMemo(
    () =>
      live.data
        .filter(
          (session) =>
            session.parentId === null && session.rootId === session.id
        )
        .filter(
          (session) =>
            filters.state !== 'live' || isLiveSession(session, live.now)
        )
        .sort(
          (a, b) =>
            Date.parse(b.lastActivityAt ?? b.startedAt) -
            Date.parse(a.lastActivityAt ?? a.startedAt)
        ),
    [live.data, live.now, filters.state]
  )

  const gridRows = useMemo(
    () =>
      buildRunsGridRows({
        sessions: roots,
        now: live.now,
        projectNames,
        usageByRunId,
        memberLabels,
        fleet: fleet.data,
      }),
    [roots, live.now, projectNames, usageByRunId, memberLabels, fleet.data]
  )

  const updateFilter = (key: keyof AgentFilters, value: string) => {
    setSelectedId(null)
    setDetail(null)
    setFilters((previous) => ({ ...previous, [key]: value }))
  }

  const clearFilters = () => {
    setSelectedId(null)
    setDetail(null)
    setFilters({ state: 'live', harness: '', projectId: '' })
    if (view === 'grid') setGroupBy('none')
  }

  const toggleColumn = (columnKey: RunsGridColumnKey) => {
    setHiddenColumns((previous) => {
      const next = new Set(previous)
      if (next.has(columnKey)) next.delete(columnKey)
      else next.add(columnKey)
      return next
    })
  }

  const selectSession = (id: string) => {
    setSelectedId(id)
    setDetail(null)
    setDetailError(false)
  }

  const activeChips: ActiveFilterChip[] = []
  if (filters.state !== 'live') {
    activeChips.push({
      id: 'state',
      field: 'State',
      value: filters.state === 'ended' ? 'Ended' : 'All',
      onRemove: () => updateFilter('state', 'live'),
      removeLabel: 'Remove state filter',
    })
  }
  if (filters.harness.trim()) {
    activeChips.push({
      id: 'harness',
      field: 'Harness',
      value: filters.harness.trim(),
      onRemove: () => updateFilter('harness', ''),
      removeLabel: 'Remove harness filter',
    })
  }
  if (filters.projectId.trim()) {
    const projectLabel = runsProjectLabel(
      projectNames[filters.projectId.trim()]
    )
    activeChips.push({
      id: 'projectId',
      field: 'Project',
      value: projectLabel,
      onRemove: () => updateFilter('projectId', ''),
      removeLabel: 'Remove project filter',
    })
  }
  if (view === 'grid' && groupBy !== 'none') {
    const groupLabel =
      RUNS_GRID_GROUP_OPTIONS.find((opt) => opt.value === groupBy)?.label ??
      groupBy
    activeChips.push({
      id: 'group',
      field: 'Group',
      value: groupLabel,
      onRemove: () => setGroupBy('none'),
      removeLabel: 'Remove group filter',
    })
  }

  const filterCount =
    (filters.state !== 'live' ? 1 : 0) +
    (filters.harness.trim() ? 1 : 0) +
    (filters.projectId.trim() ? 1 : 0)

  const currentSortLabel =
    RUNS_GRID_SORT_OPTIONS.find((opt) => opt.value === sortKey)?.label ?? 'Sort'
  const currentGroupLabel =
    RUNS_GRID_GROUP_OPTIONS.find((opt) => opt.value === groupBy)?.label ??
    'Group'

  const controls = (
    <>
      <ListViewSwitcher
        value={view}
        options={RUNS_VIEW_OPTIONS}
        onValueChange={setView}
        disabled={viewPending}
      />

      {view === 'grid' ? (
        <ListMenuButton
          label="Hide fields"
          count={hiddenColumns.size}
          icon={
            <EyeOff
              aria-hidden="true"
              className="text-fg-muted size-3.5 shrink-0"
            />
          }
          contentClassName="w-60"
        >
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-fg-muted text-caption font-medium">
                Visible columns
              </span>
              {hiddenColumns.size > 0 ? (
                <button
                  type="button"
                  onClick={() => setHiddenColumns(new Set())}
                  className="text-fg-muted hover:text-fg text-caption cursor-pointer font-medium underline-offset-4 hover:underline"
                >
                  Show all
                </button>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              {RUNS_GRID_COLUMNS.map((column) => {
                const visible = !hiddenColumns.has(column.key)
                return (
                  <label
                    key={column.key}
                    className="text-fg text-small hover:bg-hover rounded-control flex cursor-pointer items-center gap-2.5 px-1.5 py-1 transition-colors"
                  >
                    <Checkbox
                      checked={visible}
                      onCheckedChange={() => toggleColumn(column.key)}
                    />
                    <span>{column.label}</span>
                  </label>
                )
              })}
            </div>
          </div>
        </ListMenuButton>
      ) : null}

      <ListFilterMenu
        label="Filter"
        activeCount={filterCount}
        onClear={
          filterCount > 0
            ? () => setFilters({ state: 'live', harness: '', projectId: '' })
            : undefined
        }
      >
        <FilterField label="State" htmlFor="runs-filter-state">
          <NativeSelect
            id="runs-filter-state"
            aria-label="State"
            value={filters.state}
            onChange={(event) => updateFilter('state', event.target.value)}
            className="w-full"
          >
            <option value="live">Live</option>
            <option value="ended">Ended</option>
            <option value="all">All</option>
          </NativeSelect>
        </FilterField>
        <FilterField label="Harness" htmlFor="runs-filter-harness">
          <Input
            id="runs-filter-harness"
            aria-label="Harness"
            placeholder="All harnesses"
            value={filters.harness}
            onChange={(event) => updateFilter('harness', event.target.value)}
          />
        </FilterField>
        <FilterField label="Project" htmlFor="runs-filter-project">
          {projects.length > 0 ? (
            <NativeSelect
              id="runs-filter-project"
              aria-label="Project"
              value={filters.projectId}
              onChange={(event) =>
                updateFilter('projectId', event.target.value)
              }
              className="w-full"
            >
              <option value="">All projects</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <Input
              id="runs-filter-project"
              aria-label="Project"
              placeholder="Project ID"
              value={filters.projectId}
              onChange={(event) =>
                updateFilter('projectId', event.target.value)
              }
            />
          )}
        </FilterField>
      </ListFilterMenu>

      {view === 'grid' ? (
        <>
          <ListMenuButton
            label={groupBy === 'none' ? 'Group' : `Group: ${currentGroupLabel}`}
            ariaLabel="Group runs"
            icon={
              <RectangleGroup
                aria-hidden="true"
                className="text-fg-muted size-3.5 shrink-0"
              />
            }
            contentClassName="w-56"
          >
            <div
              role="radiogroup"
              aria-label="Group runs by"
              className="flex flex-col gap-1"
            >
              {RUNS_GRID_GROUP_OPTIONS.map((option) => {
                const active = groupBy === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setGroupBy(option.value)}
                    className={cn(
                      'text-small rounded-control flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                      active
                        ? 'bg-accent-soft text-fg font-medium'
                        : 'text-fg hover:bg-hover'
                    )}
                  >
                    <span>{option.label}</span>
                    {active ? (
                      <CheckIcon
                        aria-hidden="true"
                        className="text-accent-fg size-3.5 shrink-0"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </ListMenuButton>

          <ListMenuButton
            label={sortKey === 'started-desc' ? 'Sort' : currentSortLabel}
            ariaLabel="Sort runs"
            icon={
              <ChevronsUpDown
                aria-hidden="true"
                className="text-fg-muted size-3.5 shrink-0"
              />
            }
            contentClassName="w-60"
          >
            <div
              role="radiogroup"
              aria-label="Sort runs by"
              className="flex flex-col gap-1"
            >
              {RUNS_GRID_SORT_OPTIONS.map((option) => {
                const active = sortKey === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSortKey(option.value)}
                    className={cn(
                      'text-small rounded-control flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                      active
                        ? 'bg-accent-soft text-fg font-medium'
                        : 'text-fg hover:bg-hover'
                    )}
                  >
                    <span>{option.label}</span>
                    {active ? (
                      <CheckIcon
                        aria-hidden="true"
                        className="text-accent-fg size-3.5 shrink-0"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </ListMenuButton>
        </>
      ) : (
        <ListMenuButton label="Display" contentClassName="w-64">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-fg-muted text-caption font-medium">
                Scope
              </span>
              <div
                role="group"
                aria-label="Whose agents"
                className="ds-segmented w-fit"
              >
                {(['me', 'organization'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={scope === value}
                    onClick={() => setScope(value)}
                    className="ds-segment"
                  >
                    {value === 'me' ? 'Me' : 'Organization'}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              aria-pressed={groupByMachine}
              onClick={() => setGroupByMachine((value) => !value)}
              className={cn(
                'border-line focus-visible:outline-info text-small rounded-control min-h-9 border px-3 text-left font-medium transition-colors focus-visible:outline-2',
                groupByMachine ? 'bg-filled text-fg' : 'bg-raised text-fg-muted'
              )}
            >
              Group by machine
            </button>
          </div>
        </ListMenuButton>
      )}
    </>
  )

  const chipRow =
    activeChips.length > 0 ? (
      <ActiveFilterChips chips={activeChips} onClearAll={clearFilters} />
    ) : undefined

  return (
    <FleetFactsProvider fleet={fleet.data}>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Runs</PageTitle>
          <p className="sr-only">Active orchestration work and run reports.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={RUNS_ACTIONS} />
        <PageHeader.Controls>
          {controls}
          {chipRow}
        </PageHeader.Controls>
      </PageHeader.Root>

      <div className="flex flex-col gap-6">
        {live.failed || live.authRequired ? (
          <Callout
            tone="negative"
            role="alert"
            label="Runs could not be refreshed"
          >
            {live.authRequired
              ? live.status === 403
                ? 'Runs are not enabled for this workspace, or you do not have access.'
                : 'Sign in again to view runs.'
              : 'Showing the last available sessions.'}
          </Callout>
        ) : null}

        {view === 'grid' ? (
          <Card className="overflow-hidden py-0">
            <CardContent className="px-0">
              <RunsGrid
                rows={gridRows}
                hiddenColumns={hiddenColumns}
                groupBy={groupBy}
                sortKey={sortKey}
                onSortKeyChange={setSortKey}
              />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="space-y-5">
              {roots.length > 0 ? (
                groupByMachine ? (
                  <div className="space-y-5">
                    {groupSessionsByMachine(
                      roots,
                      fleet.data?.machines ?? []
                    ).map((group) => (
                      <section
                        key={group.id ?? 'none'}
                        aria-label={`Sessions on ${group.label}`}
                        data-testid="machine-group"
                        className="space-y-1"
                      >
                        <h2 className="text-fg-muted flex items-center gap-2 text-xs font-medium">
                          {group.label}
                          {group.state ? (
                            <FleetBadge
                              tone={group.state === 'Online' ? 'good' : 'warn'}
                              dot
                            >
                              {group.state}
                            </FleetBadge>
                          ) : null}
                        </h2>
                        <ul className="space-y-3">
                          {group.sessions.map((session) => (
                            <AgentSessionRow
                              key={session.id}
                              session={session}
                              now={live.now}
                              projectName={projectNames[session.projectId]}
                              onSelect={selectSession}
                            />
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {groupSessionsByUser(
                      roots,
                      fleet.data?.machines ?? [],
                      viewer,
                      scope,
                      live.now
                    ).map((user) => (
                      <section
                        key={user.userId}
                        aria-label={`Agents of ${user.label}`}
                        data-testid="user-group"
                        className="space-y-4"
                      >
                        <h2 className="text-fg flex flex-wrap items-center gap-2 text-sm font-semibold">
                          {user.label}
                          <span className="text-fg-muted text-xs font-normal">
                            {user.running} running
                            {user.stalled ? ` · ${user.stalled} stalled` : ''}
                          </span>
                        </h2>
                        {user.projects.map((project) => (
                          <section
                            key={project.key}
                            aria-label={`${project.key} agents`}
                            className="space-y-3"
                          >
                            <h3 className="text-fg-muted text-xs font-medium">
                              {project.key}
                            </h3>
                            {project.machines.map((machineGroup) => (
                              <section
                                key={machineGroup.id ?? 'none'}
                                aria-label={`Sessions on ${machineGroup.label}`}
                                className="space-y-1"
                              >
                                <h4 className="text-fg-muted text-xs">
                                  {machineGroup.label}
                                </h4>
                                <ul className="space-y-3">
                                  {machineGroup.sessions.map((session) => (
                                    <AgentSessionRow
                                      key={session.id}
                                      session={session}
                                      now={live.now}
                                      projectName={
                                        projectNames[session.projectId]
                                      }
                                      onSelect={selectSession}
                                    />
                                  ))}
                                </ul>
                              </section>
                            ))}
                          </section>
                        ))}
                      </section>
                    ))}
                  </div>
                )
              ) : !live.failed ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No runs in this view</EmptyTitle>
                    <EmptyDescription>
                      Agent runs appear here when an orchestration session
                      starts.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : null}

              {selectedId ? (
                <div className="border-divider border-t pt-5">
                  {detailError ? (
                    <Callout
                      tone="negative"
                      role="alert"
                      label="Agent session could not be loaded"
                    >
                      Select the session again to retry.
                    </Callout>
                  ) : detail ? (
                    <SelectedSessionDetails session={detail} now={live.now} />
                  ) : (
                    <p role="status" className="text-fg-muted text-sm">
                      Loading agent session…
                    </p>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}

        {children}
      </div>
    </FleetFactsProvider>
  )
}
