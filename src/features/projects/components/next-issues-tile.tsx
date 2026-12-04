import type * as React from 'react'
import type { NextIssueSuggestions } from '@876/projects/contracts'

import { InsightList, InsightTile } from '@/design-system/insights'

export type NextIssuesState =
  | {
      status: 'ok'
      suggestions: NextIssueSuggestions['data']
      cycles: NextIssueSuggestions['cycles']
    }
  | { status: 'loading' }
  | { status: 'unavailable'; reason: string }
  | { status: 'error'; message: string }

const CYCLES_SHOWN = 3

/** Ready Issues that unblock the most work. A failed read is never shown as empty. */
export function NextIssuesTile({
  state,
  title = 'Unblocks the most work',
  ...tile
}: {
  state: NextIssuesState
  title?: string
  size?: 'compact' | 'standard' | 'wide'
  period?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <InsightTile
      {...tile}
      title={title}
      state={
        state.status === 'ok'
          ? { kind: 'ready' }
          : state.status === 'loading'
            ? { kind: 'loading' }
            : state.status === 'unavailable'
              ? { kind: 'unavailable', reason: state.reason }
              : { kind: 'error', message: state.message }
      }
    >
      {state.status === 'ok' ? (
        <>
          <InsightList
            rows={state.suggestions.map((suggestion) => ({
              key: suggestion.issue.id,
              href: `/issues/${encodeURIComponent(suggestion.issue.identifier)}`,
              title: `${suggestion.issue.identifier} ${suggestion.issue.title}`,
              meta: `Unblocks ${suggestion.unblocks}`,
              tooltip: suggestion.reason,
            }))}
            maxItems={state.suggestions.length}
            emptyMessage="No dependencies to resolve."
          />
          {state.cycles.slice(0, CYCLES_SHOWN).map((cycle) => (
            <p key={cycle.join()} className="text-caption text-fg-muted">
              Circular dependency: {cycle.join(', ')}
            </p>
          ))}
          {state.cycles.length > CYCLES_SHOWN ? (
            <p className="text-caption text-fg-muted">
              {state.cycles.length - CYCLES_SHOWN} more circular dependencies
            </p>
          ) : null}
        </>
      ) : null}
    </InsightTile>
  )
}
