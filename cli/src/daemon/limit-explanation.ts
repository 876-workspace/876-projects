import {
  limitProvenanceLabel,
  usageLimitStatus,
  type AgentSession,
  type FleetStatus,
} from '@876/projects'

import { catalogHarnessKey } from '../harness.js'

type FleetAccountEntry = FleetStatus['accounts'][number]

/** One Execution that ran on the harness while a limit filled up. */
export type LimitUsageSession = Pick<
  AgentSession,
  'id' | 'title' | 'startedAt' | 'endedAt' | 'identity' | 'runtimeSummary'
>

const iso = (seconds: number) => new Date(seconds * 1000).toISOString()

/**
 * Why an account reads as limit reached: the reading that says so (window,
 * source, time and machine), the last reading before it, and the Executions
 * on that harness in between with the tokens they reported. Empty when no
 * window has reached its limit.
 */
export function explainLimitReached(
  account: FleetAccountEntry,
  fleet: Pick<FleetStatus, 'machines'>,
  sessions: readonly LimitUsageSession[],
  now: number
): string[] {
  const reached = account.windows
    .filter(
      (row) =>
        !row.cleared && usageLimitStatus(row, now).status === 'limit-reached'
    )
    .sort((a, b) => b.observedAt - a.observedAt)[0]
  if (!reached) return []
  const machine = reached.observedOnMachineId
    ? (fleet.machines.find((entry) => entry.id === reached.observedOnMachineId)
        ?.label ?? reached.observedOnMachineId)
    : null
  const lines = [
    `    limit reached in ${reached.bucket}/${reached.windowKind}: read at ${iso(reached.observedAt)} · source: ${limitProvenanceLabel(reached.provenance)}${machine ? ` · on ${machine}` : ''}`,
  ]
  const history = account.history?.find(
    (entry) =>
      entry.bucket === reached.bucket &&
      entry.windowKind === reached.windowKind &&
      entry.scopeModel === reached.scopeModel
  )
  const before = history?.points
    .filter(
      ([at, used]) => at < reached.observedAt && used !== null && used < 100
    )
    .at(-1)
  if (!before) {
    lines.push('    no earlier reading of this window is recorded')
    return lines
  }
  lines.push(`    before that: ${before[1]}% used at ${iso(before[0])}`)
  const start = before[0]
  const harness = catalogHarnessKey(reached.harnessKey)
  const ran = sessions.filter((session) => {
    const own = session.identity.harness.value
    if (!own || catalogHarnessKey(own) !== harness) return false
    const started = Date.parse(session.startedAt) / 1000
    const ended = session.endedAt ? Date.parse(session.endedAt) / 1000 : now
    return started <= reached.observedAt && ended >= start
  })
  if (!ran.length) {
    lines.push(
      `    no Execution on ${reached.harnessKey} is recorded between those readings; the usage came from outside 876 or from another organization`
    )
    return lines
  }
  lines.push(
    `    Executions on ${reached.harnessKey} between those readings (account not recorded per Execution):`
  )
  for (const session of ran.slice(0, 10)) {
    const tokens = session.runtimeSummary?.tokens
    lines.push(
      `      ${session.id} ${session.identity.model.value ?? 'unknown model'} · ${tokens ? `${tokens.in} in, ${tokens.out} out, ${tokens.cached} cached tokens` : 'tokens not reported'}`
    )
  }
  if (ran.length > 10) lines.push(`      and ${ran.length - 10} more`)
  return lines
}
