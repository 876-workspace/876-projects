'use client'

import { useState } from 'react'
import type { CleanupItem, FleetStatus, Machine } from '@876/projects/contracts'
import { formatRelativeTime } from '@/features/agents/polling/relative-time'
import { FleetBadge } from './fleet-badge'
import { Button } from '@/design-system/primitives/button'

type Proposals =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: CleanupItem[] }

/** Stop candidates and cleanup proposals for one machine, each with its reason. */
export function MachineCleanup({
  machine,
  now,
}: {
  machine: Machine
  now: number
}) {
  const [proposals, setProposals] = useState<Proposals>({ kind: 'idle' })
  const cleanup = machine.cleanup
  const loadProposals = async () => {
    setProposals({ kind: 'loading' })
    try {
      const response = await fetch(
        `/api/delivery/fleet?machine=${encodeURIComponent(machine.id)}`,
        { cache: 'no-store' }
      )
      if (!response.ok) throw new Error('unavailable')
      const body = (await response.json()) as { data: FleetStatus }
      setProposals({
        kind: 'ready',
        items: body.data.machines[0]?.cleanupReport?.proposals ?? [],
      })
    } catch {
      setProposals({ kind: 'error' })
    }
  }
  return (
    <section aria-label={`Cleanup on ${machine.label}`} className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">Cleanup</h3>
      {machine.stopCandidates.length > 0 ? (
        <ul className="divide-line divide-y" aria-label="Can be stopped">
          {machine.stopCandidates.map((candidate) => (
            <li
              key={`${candidate.pid}-${candidate.startTime}`}
              data-testid="stop-candidate"
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
            >
              <span className="text-fg min-w-0 flex-1 truncate text-sm">
                {candidate.harness ?? 'Process'} · pid {candidate.pid}
              </span>
              <FleetBadge tone="warn">Can be stopped</FleetBadge>
              <p className="text-fg-muted w-full text-xs break-words">
                {candidate.reason}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {cleanup ? (
        <p className="text-fg-muted text-xs">
          Last pass {formatRelativeTime(cleanup.finishedAt, now)} ·{' '}
          {cleanup.actions} done · {cleanup.proposals} proposed
        </p>
      ) : (
        <p className="text-fg-muted text-xs">No cleanup pass yet.</p>
      )}
      {cleanup && cleanup.proposals > 0 ? (
        proposals.kind === 'ready' ? (
          <ul className="divide-line divide-y" aria-label="Cleanup proposals">
            {proposals.items.map((item) => (
              <li
                key={`${item.kind}-${item.target}`}
                data-testid="cleanup-proposal"
                className="py-2 text-xs"
              >
                <p className="text-fg break-all">
                  <span className="text-fg-muted">{item.kind}</span>{' '}
                  {item.target}
                </p>
                <p className="text-fg-muted break-words">{item.reason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3">
            <Button
              variant={null}
              size={null}
              loading={proposals.kind === 'loading'}
              type="button"
              onClick={loadProposals}

              className="border-line text-fg hover:bg-filled focus-visible:outline-info min-h-11 rounded-lg border px-3 text-xs focus-visible:outline-2"
            >
              {`Show ${cleanup.proposals} proposed ${cleanup.proposals === 1 ? 'cleanup' : 'cleanups'}`}
            </Button>
            {proposals.kind === 'error' ? (
              <span role="status" className="text-bad text-xs">
                Proposals could not be loaded.
              </span>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  )
}
