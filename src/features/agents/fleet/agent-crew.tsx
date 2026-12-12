'use client'

import type { AgentSession } from '@876/projects/contracts'
import { cn } from '@/lib/utils'
import { toPresenceExecution } from '@/features/agents/presence/adapter'
import { rowName } from '@/features/agents/presence/agent-row'
import {
  rowFaceLine,
  useRouteResetAt,
} from '@/features/agents/presence/execution-list'
import { UNKNOWN_HARNESS } from '@/features/agents/presence/identity'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { identityLine } from '@/features/agents/presence/row-face'
import { rowStatus } from '@/features/agents/presence/row-status'
import { StatusIcon } from '@/features/agents/presence/row-status-ui'
import type { PresenceExecution } from '@/features/agents/presence/types'

function flatten(
  sessions: readonly AgentSession[],
  depth = 0
): { session: AgentSession; depth: number }[] {
  return sessions.flatMap((session) => [
    { session, depth },
    ...flatten(session.children ?? [], depth + 1),
  ])
}

/**
 * One sub-agent, by the live view display standard: short name, harness mark,
 * model · effort, and one status with a fixed reason and one time.
 */
function CrewMember({
  execution,
  depth,
  now,
}: {
  execution: PresenceExecution
  depth: number
  now: number
}) {
  const status = rowStatus(execution, now)
  const face = rowFaceLine(execution, status, now, useRouteResetAt(execution))
  const identity = identityLine(execution)
  return (
    <li
      data-testid="crew-member"
      style={{ paddingInlineStart: `${Math.min(depth, 3) * 16}px` }}
      className="min-w-0 space-y-0.5 py-2"
    >
      <p
        className="text-fg min-w-0 truncate text-sm"
        title={execution.stableTitle ?? execution.title}
      >
        {rowName(execution)}
      </p>
      {identity ||
      !(execution.queued && execution.harnessName === UNKNOWN_HARNESS) ? (
        <p className="text-fg-muted flex items-center gap-1 text-xs break-words">
          {!(execution.queued && execution.harnessName === UNKNOWN_HARNESS) ? (
            <HarnessMark
              name={execution.harnessName}
              iconKey={execution.harnessIconKey}
            />
          ) : null}
          {identity}
        </p>
      ) : null}
      <p
        data-testid="crew-face"
        data-face={status.face ?? undefined}
        className="flex min-w-0 items-center gap-1.5 text-xs"
      >
        <StatusIcon status={status} />
        <span>
          <span
            className={cn(
              status.tone === 'bad' && 'text-bad font-medium',
              status.tone === 'live' && 'text-good font-medium',
              status.tone === 'good' && 'text-fg font-medium',
              status.tone === 'muted' && 'text-fg-muted'
            )}
          >
            {face.status}
          </span>
          {face.time ? (
            <span className="text-fg-muted tabular-nums">
              {' · '}
              {face.time}
            </span>
          ) : null}
        </span>
      </p>
    </li>
  )
}

/** The sub-agents a session started: what each was for, who ran it, and where it stands. */
export function AgentCrew({
  session,
  now,
}: {
  session: AgentSession
  now: number
}) {
  const crew = flatten(session.children ?? [])
  if (crew.length === 0) return null
  return (
    <section aria-label="Sub-agents" className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">
        Sub-agents ({crew.length})
      </h3>
      <ul className="divide-line divide-y" data-testid="agent-crew">
        {crew.map(({ session: child, depth }) => (
          <CrewMember
            key={child.id}
            execution={toPresenceExecution(child, now, depth)}
            depth={depth}
            now={now}
          />
        ))}
      </ul>
    </section>
  )
}
