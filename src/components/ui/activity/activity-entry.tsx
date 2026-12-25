'use client'

import { useState } from 'react'

import { ActivityAgentMark } from '@/features/projects/components/activity-agent-mark'
import { cn } from '../lib/utils'
import {
  ACTIVITY_CIRCLE_CLASSES,
  ACTIVITY_DISC_CLASSES,
  ACTIVITY_STATUS,
  ACTIVITY_TONE_CLASSES,
  activityMarker,
} from './activity-icons'
import {
  ChangeList,
  ChangeValues,
  FactList,
  TEXT_BUTTON,
} from './activity-change'
import {
  RailSegment,
  type RailEnd,
  type RailSegmentProps,
} from './activity-rail'
import { Expandable } from './expandable'
import { ActivityTextParts } from './activity-text'
import {
  formatFullDateTime,
  formatGroupedTime,
  formatStandaloneTime,
  type TimeContext,
} from './format-time'
import type {
  ActivityEntry,
  ActivityText,
  ActivityTone,
  ActivityVariant,
} from './types'

type EntryDisplay = {
  variant: ActivityVariant
  /** True when a day heading already gives the date, so the time is the clock only. */
  grouped: boolean
  context: TimeContext
}

/** The small hollow dot a routine event shows in place of an icon. */
function RoutineDot({
  tone,
  className,
}: {
  tone: ActivityTone
  className: string
}) {
  return (
    <span
      aria-hidden="true"
      data-activity-circle=""
      className={cn(
        'shrink-0 rounded-full border-2',
        className,
        ACTIVITY_CIRCLE_CLASSES[tone]
      )}
    />
  )
}

/**
 * A detailed row's marker: a 36 px disc tinted by tone holding the event icon, or a muted disc
 * holding the routine dot. The headline's first line is centred on it.
 */
function DiscMarker({ entry }: { entry: ActivityEntry }) {
  const marker = activityMarker(entry, 'detailed')
  if (marker.kind === 'circle') {
    return (
      <span
        aria-hidden="true"
        data-activity-disc=""
        className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full"
      >
        <RoutineDot tone={marker.tone} className="size-2.5" />
      </span>
    )
  }
  const Icon = marker.icon
  return (
    <span
      aria-hidden="true"
      data-activity-disc=""
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full',
        ACTIVITY_DISC_CLASSES[marker.tone]
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'size-5 shrink-0',
          ACTIVITY_TONE_CLASSES[marker.tone],
          marker.className
        )}
      />
    </span>
  )
}

/** An outline icon, or a plain circle for routine events, centred on the headline's first line. */
function EntryMarker({
  entry,
  variant,
  size,
}: {
  entry: ActivityEntry
  variant: ActivityVariant
  size: 'normal' | 'small'
}) {
  if (variant === 'detailed' && size === 'normal') {
    return <DiscMarker entry={entry} />
  }
  const marker = activityMarker(entry, variant)
  if (marker.kind === 'circle') {
    return (
      <RoutineDot
        tone={marker.tone}
        className={
          size === 'normal' ? 'mx-1.5 mt-1.5 size-2' : 'mx-1 mt-1.5 size-2'
        }
      />
    )
  }
  const Icon = marker.icon
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        size === 'normal' ? 'size-5' : 'mt-0.5 size-4',
        'shrink-0',
        ACTIVITY_TONE_CLASSES[marker.tone],
        marker.className
      )}
    />
  )
}

/** Execution rows lead their detail line with the status word, so status is never colour alone. */
function detailParts(
  entry: ActivityEntry,
  variant: ActivityVariant
): ActivityText[] {
  const detail = entry.detail ?? []
  if (variant !== 'execution' || !entry.status) return detail
  const word = ACTIVITY_STATUS[entry.status].label
  const lead =
    entry.statusLabel && entry.statusLabel !== word
      ? [word, ' · ', entry.statusLabel]
      : [word]
  return detail.length > 0 ? [...lead, ' · ', ...detail] : lead
}

/** The last line: who, then when. */
function EntryMeta({
  entry,
  display,
}: {
  entry: ActivityEntry
  display: EntryDisplay
}) {
  const ms = entry.occurredAt * 1000
  return (
    <p
      data-activity-meta=""
      className="text-muted-foreground mt-0.5 text-xs leading-5 break-words"
    >
      {entry.actor ? (
        <>
          {entry.actorMark ? (
            <span className="me-1 inline-flex align-middle">
              <ActivityAgentMark
                iconKey={entry.actorMark.iconKey}
                name={entry.actorMark.name}
              />
            </span>
          ) : null}
          {entry.actor} ·{' '}
        </>
      ) : null}
      <time
        dateTime={new Date(ms).toISOString()}
        title={formatFullDateTime(ms, display.context)}
        className="whitespace-nowrap tabular-nums"
      >
        {display.grouped
          ? formatGroupedTime(ms, display.context)
          : formatStandaloneTime(ms, display.context)}
      </time>
    </p>
  )
}

// A detailed row's headline starts 8 px down so its first line centres on the 36 px disc.
const HEADLINE_CLASSES = {
  disc: 'text-foreground pt-2 text-[15px] leading-5 font-semibold break-words',
  plain: 'text-foreground text-sm leading-5 font-medium break-words',
} as const

function EntryContent({
  entry,
  display,
  headline,
}: {
  entry: ActivityEntry
  display: EntryDisplay
  headline: keyof typeof HEADLINE_CLASSES
}) {
  const { variant } = display
  const compact = variant === 'compact'
  const detail = detailParts(entry, variant)
  const changes = entry.changes ?? []

  return (
    <div className="min-w-0">
      <p className={HEADLINE_CLASSES[headline]}>
        <ActivityTextParts parts={entry.sentence} weight="inherit" />
      </p>
      {entry.change ? (
        <p className="mt-0.5 leading-5">
          <ChangeValues change={entry.change} />
        </p>
      ) : null}
      {detail.length > 0 ? (
        <p
          className={cn(
            'text-muted-foreground mt-0.5 text-[13px] leading-5',
            compact ? 'truncate' : 'break-words'
          )}
        >
          <ActivityTextParts parts={detail} />
        </p>
      ) : null}
      {changes.length > 0 ? (
        <div className="mt-0.5">
          <ChangeList changes={changes} collapsed={compact} />
        </div>
      ) : null}
      {entry.facts && entry.facts.length > 0 && !compact ? (
        <FactList facts={entry.facts} />
      ) : null}
      <EntryMeta entry={entry} display={display} />
    </div>
  )
}

function RelatedEntries({
  entries,
  display,
}: {
  entries: readonly ActivityEntry[]
  display: EntryDisplay
}) {
  const [expanded, setExpanded] = useState(false)
  const count = entries.length
  return (
    <div className="mt-1">
      {expanded ? (
        <Expandable>
          <ol className="flex flex-col gap-3 ps-1 pt-2">
            {entries.map((child) => (
              <li key={child.id} className="flex gap-3">
                <EntryMarker
                  entry={child}
                  variant={display.variant}
                  size="small"
                />
                <EntryContent
                  entry={child}
                  display={display}
                  headline="plain"
                />
              </li>
            ))}
          </ol>
        </Expandable>
      ) : (
        <button
          type="button"
          className={TEXT_BUTTON}
          aria-expanded={false}
          onClick={() => setExpanded(true)}
        >
          and {count} related {count === 1 ? 'change' : 'changes'}
        </button>
      )}
    </div>
  )
}

const ROW_SPACING: Record<ActivityVariant, string> = {
  detailed: 'pb-5',
  compact: 'pb-3',
  execution: 'pb-4',
}

/** One timeline row: the marker sits on the rail, the content beside it. */
export function ActivityEntryItem({
  entry,
  display,
  spaced,
  rail,
}: {
  entry: ActivityEntry
  display: EntryDisplay
  /** False for the last row of a finished list, so the list ends where the rail ends. */
  spaced: boolean
  /** This row's piece of the rail, or null when nothing follows it. */
  rail: RailSegmentProps | null
}) {
  const { variant } = display
  return (
    <li
      data-activity-entry=""
      className={cn(
        'relative col-span-2 grid grid-cols-subgrid',
        spaced && ROW_SPACING[variant]
      )}
    >
      {rail ? <RailSegment {...rail} /> : null}
      <EntryMarker entry={entry} variant={variant} size="normal" />
      <div className="min-w-0">
        <EntryContent
          entry={entry}
          display={display}
          headline={variant === 'detailed' ? 'disc' : 'plain'}
        />
        {entry.children && entry.children.length > 0 ? (
          <RelatedEntries entries={entry.children} display={display} />
        ) : null}
      </div>
    </li>
  )
}

/** Where a row's rail piece starts and where the next row's piece must stop short of. */
export function railEdge(
  entry: ActivityEntry,
  variant: ActivityVariant
): Extract<RailEnd, 'disc' | 'icon' | 'circle'> {
  // Every detailed marker is the same disc, whatever it holds.
  if (variant === 'detailed') return 'disc'
  return activityMarker(entry, variant).kind
}

export type { EntryDisplay }
