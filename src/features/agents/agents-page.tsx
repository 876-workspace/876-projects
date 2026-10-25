'use client'

import { useCallback, useEffect, useState } from 'react'
import { type AgentSession } from '@876/projects/contracts'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { AgentPresenceCard } from '@/features/agents/agent-presence-card'
import { isLiveSession } from '@/features/agents/presence/adapter'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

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
const pollInterval = () => 5000
export const AgentSessionRow = AgentPresenceCard

function SessionDetails({ session }: { session: AgentSession }) {
  return (
    <section aria-label="Selected agent session" className="space-y-3">
      <h2 className="text-fg font-medium">{session.title}</h2>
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
      <h3 className="text-fg-muted text-xs">Plan tasks</h3>
      {session.tasks?.length ? (
        <ol className="space-y-2">
          {[...session.tasks]
            .sort((a, b) => a.position - b.position)
            .map((task) => (
              <li key={task.id} className="text-fg flex gap-2 text-sm">
                <span role="img" aria-label={task.status}>
                  {
                    { done: '✓', in_progress: '◉', pending: '○', skipped: '−' }[
                      task.status
                    ]
                  }
                </span>
                <span
                  className={
                    task.status === 'done' || task.status === 'skipped'
                      ? 'text-fg-subtle line-through'
                      : ''
                  }
                >
                  {task.title}
                </span>
              </li>
            ))}
        </ol>
      ) : (
        <p className="text-fg-subtle text-sm">No plan tasks reported.</p>
      )}
    </section>
  )
}

export function AgentsPage({
  initialSessions,
  initialSelectedId,
  initialError = false,
  generatedAt,
}: {
  initialSessions: AgentSession[]
  initialSelectedId?: string
  initialError?: boolean
  generatedAt: number
}) {
  const [filters, setFilters] = useState<AgentFilters>({
    state: 'live',
    harness: '',
    projectId: '',
  })
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? null
  )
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
  const roots = live.data
    .filter(
      (session) => filters.state !== 'live' || isLiveSession(session, live.now)
    )
    .sort(
      (a, b) =>
        Date.parse(b.lastActivityAt ?? b.startedAt) -
        Date.parse(a.lastActivityAt ?? a.startedAt)
    )
  const update = (key: keyof AgentFilters, value: string) => {
    setSelectedId(null)
    setDetail(null)
    setFilters((previous) => ({ ...previous, [key]: value }))
  }
  return (
    <div className="space-y-5">
      <div
        className="text-fg-muted flex flex-wrap items-end gap-4 text-xs"
        aria-label="Agent filters"
      >
        <label className="space-y-1">
          State
          <select
            className="border-line bg-surface text-fg block min-h-11 rounded-lg border px-3"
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
              className="border-line bg-surface text-fg block min-h-11 rounded-lg border px-3"
              placeholder={key === 'harness' ? 'All harnesses' : 'Project ID'}
              value={filters[key]}
              onChange={(event) => update(key, event.target.value)}
            />
          </label>
        ))}
      </div>
      {live.failed || live.authRequired ? (
        <ProjectsNotice
          title="Agents could not be refreshed"
          description={
            live.authRequired
              ? live.status === 403
                ? 'Agents are not enabled for this workspace, or you do not have access.'
                : 'Sign in again to view agents.'
              : 'Showing the last available sessions.'
          }
        />
      ) : null}
      <ProjectsCard>
        {roots.length ? (
          <ul>
            {roots.map((session) => (
              <AgentSessionRow
                key={session.id}
                session={session}
                now={live.now}
                onSelect={(id) => {
                  setSelectedId(id)
                  setDetail(null)
                  setDetailError(false)
                }}
              />
            ))}
          </ul>
        ) : !live.failed ? (
          <ProjectsEmptyState
            title="No agents running."
            description="Agents appear here when an AI agent calls session_start through the 876 Projects MCP."
          />
        ) : null}
      </ProjectsCard>
      {selectedId ? (
        <ProjectsCard>
          {detailError ? (
            <ProjectsNotice
              title="Agent session could not be loaded"
              description="Select the session again to retry."
            />
          ) : detail ? (
            <SessionDetails session={detail} />
          ) : (
            <p role="status" className="text-fg-muted text-sm">
              Loading agent session…
            </p>
          )}
        </ProjectsCard>
      ) : null}
    </div>
  )
}
