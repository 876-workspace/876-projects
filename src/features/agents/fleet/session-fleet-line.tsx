'use client'

import { useId, useState } from 'react'
import { formatResetDuration } from '@876/projects/contracts'
import { FleetBadge } from '@/features/fleet/fleet-badge'
import { formatUtcClock, machineStateLabel } from '@/features/fleet/fleet-model'
import {
  PROVENANCE_HINTS,
  PROVENANCE_LABELS,
  sessionProvenance,
} from '@/features/fleet/provenance'
import { T3ThreadLink, t3EnvironmentUrl } from '@/features/fleet/t3-thread-link'
import type { PresenceExecution } from '@/features/agents/presence/types'
import { useFleetFacts } from './fleet-facts'
import { RuntimeActivity } from './runtime-activity'

/** The machine a session runs on, and whether it can still be reached. */
export function MachineChip({ machineId }: { machineId: string }) {
  const { machines } = useFleetFacts()
  const machine = machines.find((entry) => entry.id === machineId)
  if (!machine) return null
  const state = machineStateLabel(machine)
  return (
    <FleetBadge
      tone={state === 'Online' ? 'neutral' : 'warn'}
      dot
      title={`Machine ${machine.label}: ${state}`}
      data-testid="machine-chip"
    >
      {state === 'Online' ? machine.label : `${machine.label} · ${state}`}
    </FleetBadge>
  )
}

/** Tap or hover to read why the machine says this session can be stopped. */
export function StopCandidateBadge({ reason }: { reason: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      <button
        type="button"
        title={reason}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="focus-visible:outline-info -m-1.5 inline-flex min-h-11 items-center rounded-full p-1.5 focus-visible:outline-2"
        data-testid="stop-candidate-badge"
      >
        <FleetBadge tone="warn">Can be stopped</FleetBadge>
      </button>
      <span
        id={id}
        hidden={!open}
        className="text-fg-muted text-xs break-words"
      >
        {reason}
      </span>
    </span>
  )
}

/** Why a session ended out of quota, with the bucket and when it resets, when known. */
export function QuotaEnd({
  execution,
  now,
}: {
  execution: PresenceExecution
  now: number
}) {
  const { routes } = useFleetFacts()
  if (
    execution.state !== 'ended' ||
    (execution.runtimeSummary?.endClass !== 'quota' &&
      execution.endReason?.reason !== 'usage-limit')
  )
    return null
  const route = routes.find(
    (entry) =>
      entry.observedByExecutionId === execution.id && entry.reason === 'quota'
  )
  const bucket = route
    ? [route.harnessKey, route.bucket ?? route.model].filter(Boolean).join('/')
    : null
  const reset =
    route?.resetAt != null
      ? route.resetAt > now
        ? `resets ${formatUtcClock(route.resetAt)} (in ${formatResetDuration(route.resetAt - now)})`
        : 'reset time has passed'
      : null
  return (
    <p
      role="status"
      data-testid="quota-end"
      className="text-fg-muted flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"
    >
      <FleetBadge tone="bad">Out of quota</FleetBadge>
      {[bucket, reset].filter(Boolean).join(' · ') ||
        execution.endReason?.detail ||
        null}
    </p>
  )
}

/** Machine, provenance, stop-candidate flag, T3 thread and what the agent is doing, under one session. */
export function SessionFleetLine({
  execution,
  now,
}: {
  execution: PresenceExecution
  now: number
}) {
  const { machines, stoppable } = useFleetFacts()
  const machineId = execution.runtime?.machineId ?? null
  const provenance = sessionProvenance(execution.runtime?.authority)
  const reason = stoppable.get(execution.id)
  const threadRef = execution.runtime?.threadRef ?? null
  const hint = execution.runtime?.metadata?.environmentUrl
  const machine = machines.find((entry) => entry.id === machineId)
  const href = t3EnvironmentUrl(machine, typeof hint === 'string' ? hint : null)
  return (
    <div data-testid="session-fleet-line" className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {machineId ? <MachineChip machineId={machineId} /> : null}
        {execution.runtime ? (
          <FleetBadge
            tone={provenance === 'managed' ? 'info' : 'neutral'}
            title={PROVENANCE_HINTS[provenance]}
            data-testid="provenance-badge"
          >
            {PROVENANCE_LABELS[provenance]}
          </FleetBadge>
        ) : null}
        {reason && execution.state !== 'ended' ? (
          <StopCandidateBadge reason={reason} />
        ) : null}
        {threadRef || execution.runtime?.provider === 't3' ? (
          <T3ThreadLink threadRef={threadRef} href={href} />
        ) : null}
      </div>
      <RuntimeActivity execution={execution} now={now} />
      <QuotaEnd execution={execution} now={now} />
    </div>
  )
}
