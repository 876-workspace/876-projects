'use client'

import { useId, useState } from 'react'
import { formatClock, formatResetDuration } from '@876/projects/contracts'
import { FleetBadge } from '@/features/fleet/fleet-badge'
import { machineStateLabel } from '@/features/fleet/fleet-model'
import { useViewerTimeZone } from '@/features/fleet/use-viewer-time-zone'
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
  const timeZone = useViewerTimeZone()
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
        ? `resets ${formatClock(route.resetAt, timeZone)} (in ${formatResetDuration(route.resetAt - now)})`
        : 'reset time has passed'
      : null
  return (
    <p
      role="status"
      data-testid="quota-end"
      className="text-fg-muted flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"
    >
      <FleetBadge tone="bad">Out of quota</FleetBadge>
      {[bucket, reset].filter(Boolean).join(' · ') || null}
    </p>
  )
}

/**
 * Machine, stop-candidate flag, T3 thread and what the agent is doing, under
 * one session. Provenance and data source ride only in the activity tooltip.
 */
export function SessionFleetLine({
  execution,
  now,
  showMachine = true,
}: {
  execution: PresenceExecution
  now: number
  /** Off where the machine is already named beside it. */
  showMachine?: boolean
}) {
  const { machines, stoppable } = useFleetFacts()
  // A queued worker has not started: nothing about it can be observed yet.
  if (execution.queued) return null
  const machineId = execution.runtime?.machineId ?? null
  const provenance = sessionProvenance(execution.runtime?.authority)
  const reason = stoppable.get(execution.id)
  const threadRef = execution.runtime?.threadRef ?? null
  const hint = execution.runtime?.metadata?.environmentUrl
  const machine = machines.find((entry) => entry.id === machineId)
  const href = t3EnvironmentUrl(machine, typeof hint === 'string' ? hint : null)
  const stopReason = reason && execution.state !== 'ended' ? reason : null
  const showThread = Boolean(threadRef) || execution.runtime?.provider === 't3'
  return (
    <div data-testid="session-fleet-line" className="min-w-0 space-y-1.5">
      {(showMachine && machine) || stopReason || showThread ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {showMachine && machineId ? (
            <MachineChip machineId={machineId} />
          ) : null}
          {stopReason ? <StopCandidateBadge reason={stopReason} /> : null}
          {showThread ? (
            <T3ThreadLink threadRef={threadRef} href={href} />
          ) : null}
        </div>
      ) : null}
      <RuntimeActivity
        execution={execution}
        now={now}
        provenance={
          execution.runtime
            ? `${PROVENANCE_LABELS[provenance]}: ${PROVENANCE_HINTS[provenance]}`
            : null
        }
      />
      <QuotaEnd execution={execution} now={now} />
    </div>
  )
}
