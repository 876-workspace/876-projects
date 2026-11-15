import type { Machine } from '@876/projects/contracts'
import { formatResetDuration } from '@876/projects/contracts'

/** Operation locks held on this machine, with who holds them and when they lapse. */
export function MachineLocks({
  machine,
  now,
}: {
  machine: Machine
  now: number
}) {
  const locks = machine.locks ?? []
  return (
    <section aria-label={`Locks on ${machine.label}`} className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">Held locks</h3>
      {locks.length === 0 ? (
        <p className="text-fg-muted text-xs">No locks held.</p>
      ) : (
        <ul className="divide-line divide-y">
          {locks.map((lock) => (
            <li
              key={`${lock.scope}-${lock.fencingToken}`}
              data-testid="machine-lock"
              className="flex min-w-0 flex-wrap items-baseline gap-x-3 py-2 text-xs"
            >
              <span className="text-fg min-w-0 flex-1 truncate font-mono">
                {lock.scope}
              </span>
              <span className="text-fg-muted break-all">
                {lock.holderExecutionId}
              </span>
              <span className="text-fg-muted tabular-nums">
                {lock.expiresAt > now
                  ? `expires in ${formatResetDuration(lock.expiresAt - now)}`
                  : 'expired'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
