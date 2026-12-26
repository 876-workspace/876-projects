import type { OutsidePullRequest, WorkHandoff } from '@876/projects/contracts'
import { Callout } from '@/design-system/data/callout'
import { HandoffCard } from './handoff-card'
import { OutsidePullRequestRow } from './outside-pull-request-row'

const NONE: readonly OutsidePullRequest[] = []

/** Work of cloud agents, apart from the sessions 876 can observe. */
export function HandoffGroup({
  handoffs,
  now,
  failed,
  canManage,
  onChanged,
  rows = NONE,
  pullRequests = NONE,
  canIdentify = false,
  onIdentified = () => {},
}: {
  handoffs: readonly WorkHandoff[]
  now: number
  failed: boolean
  canManage: boolean
  onChanged: (handoff: WorkHandoff) => void
  /** Outside pull requests that no handoff on the page holds. */
  rows?: readonly OutsidePullRequest[]
  /** Every outside pull request, for the handoffs to show their own. */
  pullRequests?: readonly OutsidePullRequest[]
  canIdentify?: boolean
  onIdentified?: (pullRequest: OutsidePullRequest) => void
}) {
  if (handoffs.length === 0 && rows.length === 0 && !failed) return null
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
          {handoffs.length || rows.length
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
              pullRequests={pullRequests.filter(
                (pullRequest) => pullRequest.handoffId === handoff.id
              )}
            />
          ))}
        </ul>
      ) : null}
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((pullRequest) => (
            <OutsidePullRequestRow
              key={pullRequest.url}
              pullRequest={pullRequest}
              now={now}
              canIdentify={canIdentify}
              onChanged={onIdentified}
            />
          ))}
        </ul>
      ) : null}
    </section>
  )
}
