'use client'

import * as React from 'react'
import { RecordCollectionLink as Link } from '@/components/ui/views/record-collection-navigation'

import { cn } from '@/lib/utils'

import { useResolvedActions, useRunAction } from '../actions/action-commands'
import type { PageAction } from '../actions/types'
import { useSizeClass } from '../environment/use-size-class'

/** At most this many quick actions show. */
export const MAX_QUICK_ACTIONS = 4

/**
 * Round buttons with a caption under each, under the record's hero on
 * compact only (medium and expanded show the header's buttons instead). For
 * common, non-destructive commands: destructive actions are dropped, and at
 * most four show.
 */
export function QuickActions({
  actions,
  className,
}: {
  actions: readonly PageAction[]
  className?: string
}) {
  const size = useSizeClass()
  const shown = useResolvedActions(
    actions
      .filter((action) => action.tone !== 'destructive')
      .slice(0, MAX_QUICK_ACTIONS)
  )
  const run = useRunAction()
  if (size !== 'compact' || shown.length === 0) return null

  return (
    <div
      data-slot="record-quick-actions"
      role="group"
      aria-label="Quick actions"
      className={cn('ds-record-quick', className)}
    >
      {shown.map((action) => {

        const content = (
          <>
            <span aria-hidden="true" className="ds-record-quick-icon">
              {action.icon}
            </span>
            <span className="ds-record-quick-label">{action.label}</span>
          </>
        )
        if (action.kind === 'link' && !action.disabled) {
          const internal = action.href.startsWith('/')
          return internal ? (
            <Link
              key={action.id}
              href={action.href}
              data-action={action.id}
              className="ds-record-quick-action"
            >
              {content}
            </Link>
          ) : (
            <a
              key={action.id}
              href={action.href}
              data-action={action.id}
              className="ds-record-quick-action"
            >
              {content}
            </a>
          )
        }
        return (
          <button
            key={action.id}
            type="button"
            data-action={action.id}
            disabled={action.disabled}
            title={action.disabled ? action.disabledReason : undefined}
            onClick={() => run(action)}
            className="ds-record-quick-action"
          >
            {content}
          </button>
        )
      })}
    </div>
  )
}
