import type { WorkHandoff } from '@876/projects/contracts'
import { Callout } from '@/design-system/data/callout'
import { HandoffCard } from './handoff-card'

/** Work held by cloud agents, apart from the sessions 876 can observe. */
export function HandoffGroup({
  handoffs,
  now,
  failed,
  canManage,
  onChanged,
}: {
  handoffs: readonly WorkHandoff[]
  now: number
  failed: boolean
  canManage: boolean
  onChanged: (handoff: WorkHandoff) => void
}) {
  if (handoffs.length === 0 && !failed) return null
  return (
    <section
      aria-label="Working outside 876"
      data-testid="handoff-group"
      className="space-y-3"
    >
      <h2 className="text-fg text-sm font-semibold">Working outside 876</h2>
      {failed ? (
        <Callout
          tone="negative"
          role="alert"
          label="Work outside 876 could not be refreshed"
        >
          {handoffs.length
            ? 'Showing the last known updates.'
            : 'The sessions on this page are not affected.'}
        </Callout>
      ) : null}
      {handoffs.length ? (
        <ul className="space-y-3">
          {handoffs.map((handoff) => (
            <HandoffCard
              key={handoff.id}
              handoff={handoff}
              now={now}
              canManage={canManage}
              onChanged={onChanged}
            />
          ))}
        </ul>
      ) : null}
    </section>
  )
}
