'use client'

import { useState } from 'react'
import type { FleetAgent, Machine } from '@876/projects/contracts'
import { StopCandidateBadge } from '@/features/agents/fleet/session-fleet-line'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { resolvePresenceIdentity } from '@/features/agents/presence/identity'
import { Button } from '@/design-system/primitives/button'
import { FleetBadge } from './fleet-badge'
import { formatAgo } from '@876/projects/contracts'
import { splitAgents } from './machine-model'
import {
  PROVENANCE_HINTS,
  PROVENANCE_LABELS,
  agentProvenance,
} from './provenance'
import { T3ThreadLink, t3EnvironmentUrl } from './t3-thread-link'

function AgentIdentity({ agent }: { agent: FleetAgent }) {
  const rawHarness = agent.harness?.trim() || null
  const identity = rawHarness
    ? resolvePresenceIdentity({ harness: rawHarness, model: agent.model })
    : null
  // What the agent is doing reads better than a run id.
  const label =
    agent.title?.trim() ||
    agent.model?.trim() ||
    identity?.harnessName ||
    'Agent'
  return (
    <span className="text-fg flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium">
      {identity ? (
        <HarnessMark
          iconKey={identity.harnessIconKey}
          name={identity.harnessName}
        />
      ) : null}
      <span className="min-w-0 truncate" title={label}>
        {label}
      </span>
    </span>
  )
}

function agentLine(agent: FleetAgent, now: number): string {
  return [
    agent.title ? agent.model : null,
    agent.accountLabel ?? agent.accountRef,
    agent.startedAt !== null
      ? `started ${formatAgo(agent.startedAt, now)}`
      : null,
    agent.lastSeenAt != null
      ? `last heard ${formatAgo(agent.lastSeenAt, now)}`
      : null,
    agent.attempts && agent.attempts > 1 ? `${agent.attempts} attempts` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function AgentItem({
  agent,
  machine,
  now,
  stoppable,
  testId,
}: {
  agent: FleetAgent
  machine: Machine
  now: number
  stoppable?: ReadonlyMap<string, string>
  testId: string
}) {
  const provenance = agentProvenance(agent.provenance)
  const reason =
    (agent.executionId && stoppable?.get(agent.executionId)) ||
    (agent.pid !== null ? stoppable?.get(`pid:${agent.pid}`) : null)
  const line = agentLine(agent, now)
  return (
    <li
      data-testid={testId}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-2"
    >
      <AgentIdentity agent={agent} />
      <FleetBadge
        tone={provenance === 'managed' ? 'info' : 'neutral'}
        title={PROVENANCE_HINTS[provenance]}
      >
        {PROVENANCE_LABELS[provenance]}
      </FleetBadge>
      {reason ? <StopCandidateBadge reason={reason} /> : null}
      {agent.protected ? (
        <FleetBadge tone="neutral">Protected</FleetBadge>
      ) : null}
      {line ? (
        <p className="text-fg-muted w-full text-xs break-words">{line}</p>
      ) : null}
      {agent.t3Thread || agent.threadRef ? (
        <T3ThreadLink
          threadRef={agent.threadRef}
          href={t3EnvironmentUrl(machine)}
        />
      ) : null}
    </li>
  )
}

/** Agents doing work on one machine, and other agent processes it found. */
export function MachineAgents({
  machine,
  now,
  stoppable,
}: {
  machine: Machine
  now: number
  /** Execution ids and pids the machine says may be stopped, with their reason. */
  stoppable: ReadonlyMap<string, string>
}) {
  const { active, other } = splitAgents(machine.agents)
  return (
    <>
      <section aria-label={`Agents on ${machine.label}`} className="space-y-1">
        <h3 className="text-fg-muted text-xs font-medium">
          Active ({active.length})
        </h3>
        {active.length === 0 ? (
          <p className="text-fg-muted text-xs">No agents working here.</p>
        ) : (
          <ul className="divide-line divide-y">
            {active.map((agent, index) => (
              <AgentItem
                key={`${agent.executionId ?? agent.pid ?? index}`}
                agent={agent}
                machine={machine}
                now={now}
                stoppable={stoppable}
                testId="machine-agent"
              />
            ))}
          </ul>
        )}
      </section>
      {other.length > 0 ? (
        <details data-testid="other-processes">
          <summary className="text-fg-muted cursor-pointer text-xs font-medium">
            Other processes ({other.length})
          </summary>
          <p className="text-fg-muted pt-1 text-xs">
            Agent tools running on this machine that no run started.
          </p>
          <ul className="divide-line divide-y">
            {other.map((agent, index) => (
              <AgentItem
                key={`${agent.pid ?? index}`}
                agent={agent}
                machine={machine}
                now={now}
                stoppable={stoppable}
                testId="machine-other-process"
              />
            ))}
          </ul>
        </details>
      ) : null}
      <MachineStuckAgents machine={machine} now={now} />
    </>
  )
}

type EndState =
  | { kind: 'idle' }
  | { kind: 'confirm' }
  | { kind: 'working' }
  | { kind: 'done'; ended: number }
  | { kind: 'error'; message: string }

/**
 * Agents still marked running with no heartbeat for 15 minutes and no process
 * on the machine. Marking them ended asks once more, because it can't be undone.
 */
export function MachineStuckAgents({
  machine,
  now,
  onEnded,
}: {
  machine: Machine
  now: number
  onEnded?: () => void
}) {
  const stuck = machine.stuckAgents ?? []
  const [end, setEnd] = useState<EndState>({ kind: 'idle' })
  if (stuck.length === 0 && end.kind !== 'done') return null

  const markEnded = async () => {
    setEnd({ kind: 'working' })
    try {
      const response = await fetch(
        `/api/delivery/fleet/machines/${encodeURIComponent(machine.id)}/stuck-agents`,
        { method: 'POST', cache: 'no-store' }
      )
      if (response.status === 401 || response.status === 403) {
        setEnd({
          kind: 'error',
          message: 'You need permission to manage the fleet to do this.',
        })
        return
      }
      const body = (await response.json().catch(() => null)) as {
        data: { ended: number } | null
      } | null
      if (!response.ok || !body?.data) throw new Error('failed')
      setEnd({ kind: 'done', ended: body.data.ended })
      onEnded?.()
    } catch {
      setEnd({
        kind: 'error',
        message: 'Could not mark them ended. Try again.',
      })
    }
  }

  return (
    <section
      aria-label={`Stuck agents on ${machine.label}`}
      data-testid="stuck-agents"
      className="space-y-1"
    >
      <h3 className="text-fg-muted text-xs font-medium">
        Stuck ({stuck.length})
      </h3>
      <p className="text-fg-muted text-xs">
        Still marked running, but silent for over 15 minutes with no process on
        the machine.
      </p>
      {stuck.length > 0 && end.kind !== 'done' ? (
        <ul className="divide-line divide-y">
          {stuck.map((agent, index) => (
            <AgentItem
              key={`${agent.runId ?? agent.executionId ?? index}`}
              agent={agent}
              machine={machine}
              now={now}
              testId="machine-stuck-agent"
            />
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {end.kind === 'confirm' ? (
          <>
            <span className="text-fg text-xs">
              Mark {stuck.length} as ended? This can&apos;t be undone.
            </span>
            <Button size="xs" variant="destructive" onClick={markEnded}>
              Yes, mark ended
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setEnd({ kind: 'idle' })}
            >
              Cancel
            </Button>
          </>
        ) : end.kind === 'done' ? (
          <span role="status" className="text-fg-muted text-xs">
            {end.ended === 1
              ? 'Marked 1 agent ended.'
              : `Marked ${end.ended} agents ended.`}
          </span>
        ) : stuck.length > 0 ? (
          <Button
            size="xs"
            variant="outline"
            disabled={end.kind === 'working'}
            onClick={() => setEnd({ kind: 'confirm' })}
          >
            {end.kind === 'working' ? 'Marking ended…' : 'Mark as ended'}
          </Button>
        ) : null}
        {end.kind === 'error' ? (
          <span role="alert" className="text-bad text-xs">
            {end.message}
          </span>
        ) : null}
      </div>
    </section>
  )
}
