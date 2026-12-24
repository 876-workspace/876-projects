'use client'

import Link from 'next/link'
import { useId, useState, type SVGProps } from 'react'
import {
  createIssueFilter,
  encodeIssueFilterParam,
  type RecentlyCompleted,
} from '@876/projects/contracts'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { CheckCircleIcon, TagIcon } from '@/components/ui/icons'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import { cn } from '@/lib/utils'
import './recently-completed-row.css'

type Row = RecentlyCompleted['rows'][number]
type Rollup = Extract<Row, { type: 'rollup' }>
type Highlight = Extract<Row, { type: 'goal' | 'release' }>
type Issue = Rollup['issues'][number]
type Attribution = Row['attribution']

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

const titleClass =
  'text-fg line-clamp-2 min-w-0 text-sm leading-snug font-semibold break-words hover:underline'

function IssueLink({ issue }: { issue: Issue }) {
  return (
    <Link
      href={`/issues/${encodeURIComponent(issue.identifier)}`}
      className={titleClass}
    >
      {issue.title}
    </Link>
  )
}

/** "A and B", "A, B and C". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

function peopleLabel({ people, peopleCount }: Attribution): string | null {
  const first = people[0]
  if (!first) return null
  const others = peopleCount - 1
  return others > 0
    ? `${first.name} and ${others} ${others === 1 ? 'other' : 'others'}`
    : first.name
}

/** Who and what did the work, for the attribution's accessible name. */
function attributionLabel(attribution: Attribution): string | null {
  const { models, modelCount, team, teamCount } = attribution
  const who =
    peopleLabel(attribution) ??
    (teamCount > 1 ? `${teamCount} teams` : (team?.name ?? null))
  const extra = modelCount - models.length
  const modelNames = models.map((model) => model.name)
  if (extra > 0)
    modelNames.push(`${extra} other ${extra === 1 ? 'model' : 'models'}`)
  const what = modelNames.length ? listNames(modelNames) : null
  if (who && what) return `${who}, with ${what}`
  return who ?? (what ? `With ${what}` : null)
}

function ContributorStack({ people, peopleCount }: Attribution) {
  if (!people.length) return null
  const hidden = peopleCount - people.length
  return (
    <span aria-hidden data-slot="row-people" className="inline-flex shrink-0">
      {/* A small overlap and thin ring keep every initial readable. */}
      <AvatarGroup className="-space-x-1 *:data-[slot=avatar]:ring-1">
        {people.map((person) => (
          <Avatar key={person.userId} className="size-[18px] shrink-0">
            {person.avatar ? <AvatarImage alt="" src={person.avatar} /> : null}
            <AvatarFallback className="text-[0.5rem]">
              {initials(person.name)}
            </AvatarFallback>
          </Avatar>
        ))}
        {hidden > 0 ? (
          <AvatarGroupCount className="size-[18px] shrink-0 text-[0.5rem] ring-1">
            +{hidden}
          </AvatarGroupCount>
        ) : null}
      </AvatarGroup>
    </span>
  )
}

function TeamMark({ team }: { team: NonNullable<Attribution['team']> }) {
  return (
    <span
      aria-hidden
      data-slot="team-mark"
      className="bg-filled text-fg inline-flex size-[18px] shrink-0 items-center justify-center rounded-full text-[0.5rem] font-semibold"
      // A tint keeps the initial readable on any team colour, light or dark.
      style={
        team.color
          ? {
              backgroundColor: `color-mix(in srgb, ${team.color} 30%, transparent)`,
            }
          : undefined
      }
    >
      {initials(team.name).slice(0, 1)}
    </span>
  )
}

/** One logo per distinct brand, resolved the way `ModelName` resolves it. */
function ModelLogos({ models, modelCount }: Attribution) {
  const logos = new Map<string, { iconKey: string | null; name: string }>()
  for (const model of models) {
    const iconKey =
      resolveModelLogoKey({ model: model.key }) ??
      resolveModelLogoKey({ model: model.name })
    const id = iconKey ?? `name:${model.name}`
    if (!logos.has(id)) logos.set(id, { iconKey, name: model.name })
  }
  if (!logos.size) return null
  const hidden = modelCount - models.length
  return (
    <span
      aria-hidden
      data-slot="row-models"
      className="inline-flex shrink-0 items-center gap-1"
    >
      {[...logos.values()].slice(0, 3).map(({ iconKey, name }) => (
        <AiBrandIcon
          key={iconKey ?? name}
          iconKey={iconKey}
          name={name}
          size={16}
        />
      ))}
      {hidden > 0 ? <span className="shrink-0">+{hidden}</span> : null}
    </span>
  )
}

/**
 * The time on the left; hard right, the faces then the model logos. No names
 * are shown, so the line never wraps; the group's label names everyone.
 */
function RowMeta({ row, now }: { row: Row; now: number }) {
  const { people, team } = row.attribution
  const label = attributionLabel(row.attribution)
  const iso = new Date(row.completedAt * 1000).toISOString()

  return (
    <div className="text-fg-muted mt-1 flex min-w-0 flex-nowrap items-center justify-between gap-2 text-xs whitespace-nowrap">
      <time dateTime={iso} title={iso} className="shrink-0 tabular-nums">
        {formatCompactRelativeTime(row.completedAt, now)}
      </time>
      {label ? (
        <span
          role="img"
          aria-label={label}
          title={label}
          data-slot="row-attribution"
          className="ml-auto inline-flex shrink-0 items-center gap-1.5"
        >
          {people.length ? (
            <ContributorStack {...row.attribution} />
          ) : team ? (
            <TeamMark team={team} />
          ) : null}
          <ModelLogos {...row.attribution} />
        </span>
      ) : null}
    </div>
  )
}

/** The Issues list filtered to what the rollup counts: its goal, else project. */
function completedIssuesHref({ goal, project }: Rollup): string {
  const params = new URLSearchParams({ status: 'completed' })
  if (goal)
    params.set(
      'f',
      encodeIssueFilterParam(
        createIssueFilter([
          {
            kind: 'condition',
            field: 'goal',
            operator: 'is',
            value: goal.id,
          },
        ])
      )
    )
  else if (project) params.set('project', project.key)
  return `/issues?${params}`
}

function RollupContext({ row }: { row: Rollup }) {
  const newest = row.issues[0]
  if (!newest) return null
  return (
    <p className="text-fg-muted mt-1 flex min-w-0 text-xs whitespace-pre">
      {row.goal ? (
        // The goal name is the title, so the count is stated here.
        <span className="shrink-0">{`${row.count} issues completed · `}</span>
      ) : null}
      <span className="min-w-0 truncate">{`Including "${newest.title}"`}</span>
      {row.goal ? null : (
        <span className="shrink-0">{` + ${row.count - 1} more`}</span>
      )}
    </p>
  )
}

function TargetIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5.25" />
      <circle cx="12" cy="12" r="1.5" />
    </svg>
  )
}

function LayersIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 3 3 7.5l9 4.5 9-4.5L12 3Z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </svg>
  )
}

/** Each kind of row has its icon, label and tinted tile. */
const rowTypes = {
  goal: {
    Icon: TargetIcon,
    label: 'Goal completed',
    className: 'bg-violet-soft text-violet-fg',
  },
  rollup: {
    Icon: LayersIcon,
    label: 'Issues completed',
    className: 'bg-blue-soft text-blue-fg',
  },
  issue: {
    Icon: CheckCircleIcon,
    label: 'Issue completed',
    className: 'bg-good-soft text-good-fg',
  },
  release: {
    Icon: TagIcon,
    label: 'Release published',
    className: 'bg-amber-soft text-amber-fg',
  },
} as const

/** The kind of thing that finished; the project stays in the context line. */
function LeadingMark({ row }: { row: Row }) {
  const { Icon, label, className } = rowTypes[row.type]
  return (
    <span
      role="img"
      aria-label={label}
      data-slot="row-type"
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-lg',
        className
      )}
    >
      <Icon aria-hidden className="size-[18px]" />
    </span>
  )
}

function HighlightSummary({ row }: { row: Highlight }) {
  const { project } = row
  const href =
    row.type === 'goal'
      ? `/goals/${encodeURIComponent(row.goal.id)}`
      : project
        ? `/projects/${encodeURIComponent(project.id)}/releases/${encodeURIComponent(row.releaseId)}`
        : null
  const title = row.type === 'goal' ? row.goal.name : row.name
  const context = [
    ...(row.type === 'goal'
      ? [
          'Goal completed',
          `${row.issueCount} ${row.issueCount === 1 ? 'issue' : 'issues'}`,
        ]
      : ['Release', row.version]),
    ...(project ? [project.name] : []),
  ].join(' · ')

  return (
    <>
      {href ? (
        <Link href={href} className={titleClass}>
          {title}
        </Link>
      ) : (
        <p className="text-fg text-sm leading-snug font-semibold">{title}</p>
      )}
      <p className="text-fg-muted mt-1 truncate text-xs">{context}</p>
    </>
  )
}

export function RecentlyCompletedRow({
  row,
  now,
  arrived = false,
}: {
  row: Row
  now: number
  /** New since the last snapshot: it gets one shimmer pass. */
  arrived?: boolean
}) {
  const [open, setOpen] = useState(false)
  const expandedId = useId()
  const project = row.project

  return (
    <li
      className={cn(
        'min-w-0 px-3 py-2.5',
        arrived && 'recently-completed-arrived'
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <LeadingMark row={row} />
        <div className="min-w-0 flex-1">
          {row.type === 'goal' || row.type === 'release' ? (
            <HighlightSummary row={row} />
          ) : row.type === 'issue' ? (
            <>
              <IssueLink issue={row.issue} />
              <p className="text-fg-muted mt-1 truncate text-xs">
                <span className="font-mono">{row.issue.identifier}</span>
                {project ? ` · ${project.name}` : null}
              </p>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={expandedId}
                onClick={() => setOpen((value) => !value)}
                className="text-fg line-clamp-2 w-full text-left text-sm leading-snug font-semibold break-words hover:underline"
              >
                {row.goal
                  ? row.goal.name
                  : `${row.count} issues completed${project ? ` in ${project.name}` : ''}`}
              </button>
              <RollupContext row={row} />
            </>
          )}
          <RowMeta row={row} now={now} />
          {row.type === 'rollup' ? (
            <ul
              id={expandedId}
              hidden={!open}
              className="mt-2 min-w-0 space-y-2"
            >
              {row.issues.map((issue) => (
                <li key={issue.id}>
                  <IssueLink issue={issue} />
                  <span className="text-fg-muted font-mono text-xs">
                    {issue.identifier}
                  </span>
                </li>
              ))}
              {row.count > row.issues.length ? (
                <li>
                  <Link
                    href={completedIssuesHref(row)}
                    className="text-small text-fg-body font-medium hover:underline"
                  >
                    View all {row.count}
                  </Link>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  )
}
