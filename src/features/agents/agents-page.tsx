'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { type AgentSession, type FleetStatus } from '@876/projects/contracts'
import { cn } from '@/lib/utils'
import { FleetBadge } from '@/features/fleet/fleet-badge'
import { AgentPresenceCard } from '@/features/agents/agent-presence-card'
import { isLiveSession } from '@/features/agents/presence/adapter'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { fetchFleet, FLEET_REFRESH_MS } from '@/features/fleet/fleet-page'
import { toPresenceExecution } from './presence/adapter'
import { AgentCrew } from './fleet/agent-crew'
import { AgentTrail } from './fleet/agent-trail'
import { FleetFactsProvider } from './fleet/fleet-facts'
import { SessionFleetLine } from './fleet/session-fleet-line'
import { SessionTimeline } from './fleet/session-timeline'
import { groupSessionsByMachine } from './fleet/group-by-machine'
import { groupSessionsByUser, type LiveViewScope } from './fleet/group-by-user'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

export type AgentFilters = {
  state: 'live' | 'ended' | 'all'
  harness: string
  projectId: string
}
export function agentSessionsQuery(filters: AgentFilters) {
  const query = new URLSearchParams({ state: filters.state, limit: '50' })
  if (filters.harness.trim()) query.set('harness', filters.harness.trim())
  if (filters.projectId.trim()) query.set('projectId', filters.projectId.trim())
  return query.toString()
}
const pollInterval = () => 30_000
const fleetInterval = () => FLEET_REFRESH_MS
export const AgentSessionRow = AgentPresenceCard

function SessionDetails({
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
      <AgentTrail tasks={session.tasks ?? []} />
      <AgentCrew session={session} now={now} />
      <SessionTimeline executionId={session.id} />
    </section>
  )
}

export const ROLE_TO_INTENT: Record<string, string> = {
  researcher: 'research',
  planner: 'planning',
  implementer: 'implementation',
  reviewer: 'review',
  verifier: 'verification',
  documenter: 'documentation',
}

export function isSessionRoleIncluded(
  role: string | null | undefined,
  include?: string[] | null
): boolean {
  if (!include) return true
  if (role === 'orchestrator') return true
  if (!role) return true
  const intent = ROLE_TO_INTENT[role]
  if (!intent) return true
  return include.includes(intent)
}

function filterSessionTree(
  session: AgentSession,
  include?: string[] | null
): AgentSession | null {
  if (!isSessionRoleIncluded(session.identity?.role, include)) {
    return null
  }
  if (!session.children?.length) {
    return session
  }
  const filteredChildren = session.children
    .map((child) => filterSessionTree(child, include))
    .filter((child): child is AgentSession => child !== null)
  return {
    ...session,
    children: filteredChildren,
  }
}

function countSessions(sessions: AgentSession[]): number {
  let count = 0
  for (const session of sessions) {
    count += 1
    if (session.children?.length) {
      count += countSessions(session.children)
    }
  }
  return count
}

export function AgentsPage({
  initialSessions,
  initialSelectedId,
  initialError = false,
  generatedAt,
  liveViewInclude,
  initialFleet = null,
  viewer = { id: 'me' },
}: {
  initialSessions: AgentSession[]
  initialSelectedId?: string
  initialError?: boolean
  generatedAt: number
  liveViewInclude?: string[]
  initialFleet?: FleetStatus | null
  viewer?: { id: string; name?: string | null }
}) {
  const [filters, setFilters] = useState<AgentFilters>({
    state: 'live',
    harness: '',
    projectId: '',
  })
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? null
  )
  const [groupByMachine, setGroupByMachine] = useState(false)
  const [scope, setScope] = useState<LiveViewScope>('me')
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
    pollInterval
  )
  // Machines report on a slower heartbeat than sessions do, so they refresh on their own clock.
  const fleet = useLiveSnapshot(
    initialFleet,
    generatedAt,
    initialFleet ? 'ok' : 'error',
    true,
    fetchFleet,
    fleetInterval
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
  const eligibleRoots = live.data
    .filter(
      (session) => session.parentId === null && session.rootId === session.id
    )
    .filter(
      (session) => filters.state !== 'live' || isLiveSession(session, live.now)
    )
    .sort(
      (a, b) =>
        Date.parse(b.lastActivityAt ?? b.startedAt) -
        Date.parse(a.lastActivityAt ?? a.startedAt)
    )
  const roots = liveViewInclude
    ? eligibleRoots
        .map((session) => filterSessionTree(session, liveViewInclude))
        .filter((session): session is AgentSession => session !== null)
    : eligibleRoots
  const hasHiddenSessions = liveViewInclude
    ? countSessions(eligibleRoots) > countSessions(roots)
    : false
  const update = (key: keyof AgentFilters, value: string) => {
    setSelectedId(null)
    setDetail(null)
    setFilters((previous) => ({ ...previous, [key]: value }))
  }
  const selectSession = (id: string) => {
    setSelectedId(id)
    setDetail(null)
    setDetailError(false)
  }
  return (
    <FleetFactsProvider fleet={fleet.data}>
      <div className="space-y-5">
        <div
          className="text-fg-muted flex flex-wrap items-end gap-4 text-xs"
          aria-label="Agent filters"
        >
          <label className="space-y-1">
            State
            <select
              className="border-line bg-raised text-fg block min-h-11 rounded-lg border px-3"
              value={filters.state}
              onChange={(event) => update('state', event.target.value)}
            >
              <option value="live">Live</option>
              <option value="ended">Ended</option>
              <option value="all">All</option>
            </select>
          </label>
          {(['harness', 'projectId'] as const).map((key) => (
            <label key={key} className="space-y-1">
              {key === 'harness' ? 'Harness' : 'Project'}
              <input
                className="border-line bg-raised text-fg block min-h-11 rounded-lg border px-3"
                placeholder={key === 'harness' ? 'All harnesses' : 'Project ID'}
                value={filters[key]}
                onChange={(event) => update(key, event.target.value)}
              />
            </label>
          ))}
          <div
            role="group"
            aria-label="Whose agents"
            className="border-line flex min-h-11 overflow-hidden rounded-lg border"
          >
            {(['me', 'organization'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScope(value)}
                className={cn(
                  'focus-visible:outline-info px-3 focus-visible:outline-2',
                  scope === value
                    ? 'bg-filled text-fg'
                    : 'bg-raised text-fg-muted'
                )}
              >
                {value === 'me' ? 'Me' : 'Organization'}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={groupByMachine}
            onClick={() => setGroupByMachine((value) => !value)}
            className={cn(
              'border-line focus-visible:outline-info min-h-11 rounded-lg border px-3 focus-visible:outline-2',
              groupByMachine ? 'bg-filled text-fg' : 'bg-raised text-fg-muted'
            )}
          >
            Group by machine
          </button>
        </div>
        {live.failed || live.authRequired ? (
          <Callout
            tone="negative"
            role="alert"
            label="Agents could not be refreshed"
          >
            {live.authRequired
              ? live.status === 403
                ? 'Agents are not enabled for this workspace, or you do not have access.'
                : 'Sign in again to view agents.'
              : 'Showing the last available sessions.'}
          </Callout>
        ) : null}
        {hasHiddenSessions ? (
          <p className="text-fg-muted text-sm">
            <Link
              href="/settings/personal-agents"
              className="text-fg focus-visible:outline-info hover:underline focus-visible:outline-2"
            >
              Some sessions are hidden by your live view settings.
            </Link>
          </p>
        ) : null}
        {roots.length ? (
          groupByMachine ? (
            <div className="space-y-5">
              {groupSessionsByMachine(roots, fleet.data?.machines ?? []).map(
                (group) => (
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
                          onSelect={selectSession}
                        />
                      ))}
                    </ul>
                  </section>
                )
              )}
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
          <Card>
            <CardContent>
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>No agents running.</EmptyTitle>
                  <EmptyDescription>
                    Agents appear here when an AI agent calls session_start
                    through the 876 Projects MCP.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </CardContent>
          </Card>
        ) : null}
        {selectedId ? (
          <Card>
            <CardContent>
              {detailError ? (
                <Callout
                  tone="negative"
                  role="alert"
                  label="Agent session could not be loaded"
                >
                  Select the session again to retry.
                </Callout>
              ) : detail ? (
                <SessionDetails session={detail} now={live.now} />
              ) : (
                <p role="status" className="text-fg-muted text-sm">
                  Loading agent session…
                </p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </FleetFactsProvider>
  )
}
