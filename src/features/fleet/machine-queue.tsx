import type { Machine } from '@876/projects/contracts'
import { FleetBadge } from './fleet-badge'
import { formatMb } from './fleet-model'

function age(seconds: number): string {
  const value = Math.max(0, Math.round(seconds))
  if (value < 60) return `${value}s`
  if (value < 3600) return `${Math.round(value / 60)}m`
  return `${Math.round(value / 3600)}h`
}

const PROVENANCE_LABEL = {
  queued: 'Queued',
  guarded: 'Guarded',
  observed: 'Observed',
} as const

/** Heavy now: what is running and who is waiting for capacity on this machine. */
export function MachineQueue({
  machine,
  now,
}: {
  machine: Machine
  now: number
}) {
  const heavy = machine.snapshot?.heavy
  const entries = heavy?.entries ?? []
  const waiters = heavy?.waiters ?? []
  return (
    <section
      aria-label={`Heavy work on ${machine.label}`}
      className="space-y-2"
    >
      <h3 className="text-fg-muted text-xs font-medium">Heavy now</h3>
      {entries.length === 0 && waiters.length === 0 ? (
        <p className="text-fg-muted text-xs">Nothing heavy is running.</p>
      ) : (
        <ul className="divide-line divide-y">
          {entries.map((entry) => (
            <li
              key={`${entry.key}-${entry.pidStart}`}
              data-testid="heavy-running"
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
            >
              <span className="text-fg min-w-0 flex-1 truncate font-mono text-xs">
                {entry.key}
              </span>
              <FleetBadge tone="info" live>
                Running
              </FleetBadge>
              <FleetBadge>{PROVENANCE_LABEL[entry.provenance]}</FleetBadge>
              <p className="text-fg-muted w-full text-xs break-words">
                {entry.who} · {formatMb(entry.rssMb)} (peak{' '}
                {formatMb(entry.peakMb)}) · {age(now - entry.startedAt)}
              </p>
            </li>
          ))}
          {waiters.map((waiter) => (
            <li
              key={`${waiter.key}-${waiter.position}`}
              data-testid="heavy-waiting"
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
            >
              <span className="text-fg min-w-0 flex-1 truncate font-mono text-xs">
                {waiter.key}
              </span>
              <FleetBadge tone="warn" dot>
                Waiting for capacity
              </FleetBadge>
              <p className="text-fg-muted w-full text-xs break-words">
                #{waiter.position} · {waiter.who}
                {waiter.behindKey ? ` · behind ${waiter.behindKey}` : ''}
                {waiter.waitedMs !== undefined
                  ? ` · waited ${age(waiter.waitedMs / 1000)}`
                  : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
