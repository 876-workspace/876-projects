'use client'

import { useState } from 'react'

import { ArrowRightIcon } from '../icons'
import { cn } from '../lib/utils'
import { Expandable } from './expandable'
import type { ActivityChange } from './types'

export const CHANGE_ROW_LIMIT = 3

export const TEXT_BUTTON =
  'text-foreground focus-visible:ring-ring -ml-1 rounded-sm px-1 py-2.5 text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none max-sm:min-h-11 sm:py-1'

const EMPTY_VALUE = '—'

/** Long text is not set side by side: it says it changed and opens on request. */
function LongChange({ change }: { change: ActivityChange }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <span className="block">
      <span className="text-foreground text-sm font-medium">changed</span>{' '}
      <button
        type="button"
        className={TEXT_BUTTON}
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        {expanded ? 'Hide' : 'Show'}
      </button>
      {expanded ? (
        <Expandable>
          <span className="text-muted-foreground block text-[13px] break-words whitespace-pre-wrap">
            {change.before ?? EMPTY_VALUE}
          </span>
          <span className="text-foreground mt-2 block text-sm break-words whitespace-pre-wrap">
            {change.after ?? EMPTY_VALUE}
          </span>
        </Expandable>
      ) : null}
    </span>
  )
}

/**
 * Before in smaller muted text, an arrow, after at headline size and weight, so the new value is
 * what the eye lands on without shouting. A masked value only says it changed.
 */
export function ChangeValues({ change }: { change: ActivityChange }) {
  const after = 'text-foreground text-sm font-medium'
  if (change.masked) {
    return <span className={after}>changed</span>
  }
  if (change.long) return <LongChange change={change} />
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 break-words">
      <span className="text-muted-foreground text-[13px]">
        {change.before ?? EMPTY_VALUE}
      </span>
      <ArrowRightIcon
        className="text-muted-foreground size-3.5 shrink-0 rtl:rotate-180"
        aria-hidden="true"
      />
      <span className={after}>{change.after ?? EMPTY_VALUE}</span>
    </span>
  )
}

/** A borderless two-column list; one column on phones (label above value). */
export function ChangeList({
  changes,
  collapsed,
}: {
  changes: readonly ActivityChange[]
  collapsed: boolean
}) {
  const [expanded, setExpanded] = useState(false)

  if (collapsed) {
    return (
      <p className="text-muted-foreground text-sm leading-5">
        {changes.length} fields changed
      </p>
    )
  }

  const hidden = Math.max(changes.length - CHANGE_ROW_LIMIT, 0)

  return (
    <div>
      <ChangeRows changes={changes.slice(0, CHANGE_ROW_LIMIT)} />
      {hidden > 0 && expanded ? (
        <Expandable>
          <ChangeRows
            changes={changes.slice(CHANGE_ROW_LIMIT)}
            className="pt-1"
          />
        </Expandable>
      ) : null}
      {hidden > 0 && !expanded ? (
        <button
          type="button"
          className={TEXT_BUTTON}
          aria-expanded={false}
          onClick={() => setExpanded(true)}
        >
          Show all
        </button>
      ) : null}
    </div>
  )
}

function ChangeRows({
  changes,
  className,
}: {
  changes: readonly ActivityChange[]
  className?: string
}) {
  return (
    <dl
      className={cn(
        'grid grid-cols-1 gap-x-4 gap-y-1 text-sm leading-5 sm:grid-cols-[minmax(0,10rem)_1fr]',
        className
      )}
    >
      {changes.map((change) => (
        <div key={change.label} className="contents">
          <dt className="text-muted-foreground break-words">{change.label}</dt>
          <dd className="mb-1 sm:mb-0">
            <ChangeValues change={change} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** One fact per line in a rounded box: the only bordered element a timeline draws. */
export function FactList({ facts }: { facts: readonly string[] }) {
  return (
    <ul
      data-activity-facts=""
      className="text-foreground mt-2 rounded-lg border px-3 py-2 text-sm leading-6"
    >
      {facts.map((fact) => (
        <li key={fact} className="break-words">
          {fact}
        </li>
      ))}
    </ul>
  )
}
