import type { Machine } from '@876/projects/contracts'
import { formatRelativeTime } from '@/features/agents/polling/relative-time'
import { StopCandidateBadge } from '@/features/agents/fleet/session-fleet-line'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { resolvePresenceIdentity } from '@/features/agents/presence/identity'
import { FleetBadge } from './fleet-badge'
import {
  PROVENANCE_HINTS,
  PROVENANCE_LABELS,
  agentProvenance,
} from './provenance'
import { T3ThreadLink, t3EnvironmentUrl } from './t3-thread-link'

/** The agents on one machine, each with who it is, where it stands and how we know. */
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
  return (
    <section aria-label={`Agents on ${machine.label}`} className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">
        Agents ({machine.agents.length})
      </h3>
      {machine.agents.length === 0 ? (
        <p className="text-fg-muted text-xs">No agents on this machine.</p>
      ) : (
        <ul className="divide-line divide-y">
          {machine.agents.map((agent, index) => {
            const identity = resolvePresenceIdentity({
              harness: agent.harness,
              model: agent.model,
            })
            const provenance = agentProvenance(agent.provenance)
            const reason =
              (agent.executionId && stoppable.get(agent.executionId)) ||
              (agent.pid !== null ? stoppable.get(`pid:${agent.pid}`) : null)
            return (
              <li
                key={`${agent.executionId ?? agent.pid ?? index}`}
                data-testid="machine-agent"
                className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-2"
              >
                <span className="text-fg flex min-w-0 flex-1 items-center gap-1 text-sm font-medium">
                  {agent.harness ? (
                    <HarnessMark
                      name={identity.harnessName}
                      iconKey={identity.harnessIconKey}
                    />
                  ) : null}
                  <span className="truncate">
                    {agent.model || (!agent.harness ? 'Agent' : null)}
                  </span>
                </span>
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
                <p className="text-fg-muted w-full text-xs break-words">
                  {[
                    agent.accountLabel ?? agent.accountRef,
                    agent.state,
                    agent.runId ? `Run ${agent.runId}` : null,
                    agent.startedAt !== null
                      ? `started ${formatRelativeTime(agent.startedAt, now)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {agent.t3Thread || agent.threadRef ? (
                  <T3ThreadLink
                    threadRef={agent.threadRef}
                    href={t3EnvironmentUrl(machine)}
                  />
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
