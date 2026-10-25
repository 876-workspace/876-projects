'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  agentSessionState,
  type AgentSession,
  type AgentSessionState,
} from '@876/projects/contracts'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'

const stateTone: Record<AgentSessionState, StatusTone> = {
  active: 'positive',
  idle: 'info',
  stalled: 'warning',
  ended: 'neutral',
}
const stateText: Record<AgentSessionState, string> = {
  active: 'Live',
  idle: 'Quiet',
  stalled: 'Telemetry lost',
  ended: 'Ended',
}
const STALE_SECONDS = 15 * 60

type Rollup = { agents: number; live: number; done: number; failed: number }
function rollup(session: AgentSession, now: number): Rollup {
  const own = agentSessionState(session, now * 1000)
  return (session.children ?? []).reduce<Rollup>(
    (sum, child) => {
      const r = rollup(child, now)
      return {
        agents: sum.agents + r.agents,
        live: sum.live + r.live,
        done: sum.done + r.done,
        failed: sum.failed + r.failed,
      }
    },
    {
      agents: 1,
      live: own === 'active' ? 1 : 0,
      done: session.outcome === 'completed' ? 1 : 0,
      failed: session.outcome === 'failed' ? 1 : 0,
    }
  )
}
function flatten(session: AgentSession): AgentSession[] {
  return (session.children ?? []).flatMap((child) => [child, ...flatten(child)])
}
const label = (value: string | null | undefined) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : null
const join = (parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' · ')

function Avatar({
  session,
  tone,
  className = 'size-9',
}: {
  session: AgentSession
  tone: StatusTone
  className?: string
}) {
  const initial = (
    session.identity.model.value ??
    session.identity.harness.value ??
    '?'
  )
    .charAt(0)
    .toUpperCase()
  return (
    <span className="relative inline-flex shrink-0">
      <span
        aria-hidden="true"
        className={`bg-surface-2 border-line text-fg flex items-center justify-center rounded-full border text-sm font-semibold ${className}`}
      >
        {initial}
      </span>
      <StatusDot
        tone={tone}
        label={stateText[session.state]}
        className="border-surface absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border"
      />
    </span>
  )
}

export function ProgressGrid({ done, total }: { done: number; total: number }) {
  if (!total) return null
  return (
    <div className="flex items-center gap-3">
      <div
        className="flex flex-1 gap-0.5"
        role="progressbar"
        aria-label="Task progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        {Array.from({ length: Math.min(total, 40) }, (_, index) => (
          <span
            key={index}
            className={`h-1.5 flex-1 rounded-sm ${
              index < Math.round((done / total) * Math.min(total, 40))
                ? 'bg-good'
                : 'bg-line'
            }`}
          />
        ))}
      </div>
      <span aria-label="Plan progress" className="text-fg-muted text-xs">
        {done}/{total}
      </span>
    </div>
  )
}

function Todos({ session }: { session: AgentSession }) {
  if (!session.tasks?.length) return null
  const icons = { done: '✓', in_progress: '◉', pending: '○', skipped: '−' }
  return (
    <ol className="space-y-1">
      {[...session.tasks]
        .sort((a, b) => a.position - b.position)
        .map((task) => (
          <li key={task.id} className="text-fg flex gap-2 text-sm">
            <span role="img" aria-label={task.status}>
              {icons[task.status]}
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
  )
}

function AgentLine({
  session,
  now,
  onSelect,
}: {
  session: AgentSession
  now: number
  onSelect: (id: string) => void
}) {
  const state = agentSessionState(session, now * 1000)
  const last = Date.parse(session.lastActivityAt ?? session.startedAt) / 1000
  const age = formatCompactRelativeTime(last, now)
  const stale = state !== 'ended' && now - last > STALE_SECONDS
  return (
    <div className="flex items-start gap-3">
      <Avatar session={session} tone={stateTone[state]} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-fg truncate text-sm font-semibold">
          {session.identity.model.value ?? session.title}
        </p>
        <p className="text-fg-muted text-xs">
          {join([
            label(session.identity.harness.value),
            label(session.identity.role),
            age,
          ])}
        </p>
        <p className="text-fg-muted text-xs">
          {stateText[state]} · {age}
        </p>
        {stale ? (
          <p className="text-warn text-xs">last seen {age} ago</p>
        ) : null}
      </div>
      <button
        className="text-fg-muted min-h-11 text-xs underline"
        onClick={() => onSelect(session.id)}
      >
        Details
      </button>
    </div>
  )
}

/** Presence card for one session; children expand recursively. */
export function AgentPresenceCard({
  session,
  now,
  selected,
  selectedId,
  onSelect,
  nested = false,
}: {
  session: AgentSession
  now: number
  selected?: boolean
  selectedId?: string | null
  onSelect: (id: string) => void
  nested?: boolean
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const state = agentSessionState(session, now * 1000)
  const children = session.children ?? []
  const all = flatten(session)
  const totals = rollup(session, now)
  const last = Date.parse(session.lastActivityAt ?? session.startedAt) / 1000
  const age = formatCompactRelativeTime(last, now)
  return (
    <li>
      <article
        className={`border-line bg-surface space-y-3 border-b py-4 ${nested ? 'pl-4' : ''}`}
      >
        <header className="text-fg-muted flex items-center gap-2 text-xs">
          <StatusDot
            tone={stateTone[state]}
            label={stateText[state]}
            className="size-2"
          />
          {session.issueKey ? (
            <Link
              className="text-fg-muted"
              href={`/issues/${encodeURIComponent(session.issueKey)}`}
            >
              {session.issueKey}
            </Link>
          ) : null}
          <span>
            {state === 'stalled' ? `Telemetry lost ${age}` : stateText[state]}
          </span>
          <button
            className="ml-auto min-h-11 px-2"
            aria-label={collapsed ? 'Expand card' : 'Collapse card'}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? '▸' : '▾'}
          </button>
        </header>
        <div className="space-y-1">
          <button
            className="text-fg min-h-11 text-left text-lg font-semibold"
            aria-pressed={
              selectedId ? selectedId === session.id : (selected ?? false)
            }
            onClick={() => onSelect(session.id)}
          >
            {session.title}
          </button>
          <p>
            <span className="bg-surface-2 text-fg-muted rounded-full px-2 py-0.5 text-xs capitalize">
              {session.stage}
            </span>
          </p>
          {session.currentTask ? (
            <p className="text-fg-muted text-sm">{session.currentTask}</p>
          ) : null}
        </div>
        {collapsed ? null : (
          <>
            <div className="flex items-start gap-3">
              <Avatar
                session={session}
                tone={stateTone[state]}
                className="size-11"
              />
              <div className="min-w-0 flex-1">
                <p className="text-fg truncate text-sm font-bold">
                  {session.identity.model.value ?? session.title}
                </p>
                <p className="text-fg-muted text-xs">
                  {join([
                    label(session.identity.harness.value),
                    session.identity.reasoningEffort.value,
                    label(session.identity.role),
                    age,
                  ])}
                </p>
              </div>
              {session.taskCounts.done ? (
                <span
                  className="text-fg-muted text-xs"
                  aria-label="Completed tasks"
                >
                  ✦ {session.taskCounts.done}
                </span>
              ) : null}
            </div>
            {children.length ? (
              <div className="border-line flex items-center gap-2 border-y py-2">
                <span className="text-fg-muted text-xs">
                  Subagents {all.length} ·{' '}
                  {totals.live - (state === 'active' ? 1 : 0)} live
                </span>
                <span className="flex -space-x-2">
                  {all.slice(0, 6).map((child) => (
                    <Avatar
                      key={child.id}
                      session={child}
                      tone={stateTone[agentSessionState(child, now * 1000)]}
                      className="size-6"
                    />
                  ))}
                </span>
                <span className="text-fg-subtle ml-auto text-xs">
                  {totals.agents} agents · {totals.live} live · {totals.done}{' '}
                  done · {totals.failed} failed
                </span>
              </div>
            ) : null}
            {session.summary || session.note ? (
              <p className="text-fg-muted text-sm whitespace-pre-wrap">
                {session.summary ?? session.note}
              </p>
            ) : null}
            <section aria-label="Current" className="space-y-3">
              <h3 className="text-fg-muted text-xs font-medium">Current</h3>
              <AgentLine session={session} now={now} onSelect={onSelect} />
              {all.slice(0, 5).map((child) => (
                <AgentLine
                  key={child.id}
                  session={child}
                  now={now}
                  onSelect={onSelect}
                />
              ))}
            </section>
            <ProgressGrid
              done={session.taskCounts.done}
              total={session.taskCounts.total}
            />
            {children.length || session.tasks?.length ? (
              <button
                className="text-fg-muted min-h-11 text-xs"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? '▾' : '▸'}{' '}
                {children.length ? `${all.length} workers` : 'Todos'}
              </button>
            ) : null}
          </>
        )}
      </article>
      {expanded && !collapsed ? (
        children.length ? (
          <ul>
            {children.map((child) => (
              <AgentPresenceCard
                key={child.id}
                session={child}
                now={now}
                selectedId={selectedId}
                onSelect={onSelect}
                nested
              />
            ))}
          </ul>
        ) : (
          <div className="py-2 pl-4">
            <Todos session={session} />
          </div>
        )
      ) : null}
    </li>
  )
}
