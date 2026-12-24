'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import {
  createIssueFilter,
  encodeIssueFilterParam,
  type RecentlyCompleted,
} from '@876/projects/contracts'
import { ModelName } from '@/ai/catalog/model-name'
import {
  ArchiveBoxIcon,
  HashtagIcon,
  RectangleStackIcon,
} from '@/components/ui/icons'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import { ProjectMark } from '@/features/projects/project-mark'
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

function ContributorStack({ people, peopleCount }: Attribution) {
  const first = people[0]
  if (!first) return null
  const others = peopleCount - 1
  const label =
    others > 0
      ? `${first.name} and ${others} ${others === 1 ? 'other' : 'others'}`
      : first.name
  const hidden = peopleCount - people.length
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex shrink-0"
    >
      {/* A small overlap and thin ring keep every initial readable. */}
      <AvatarGroup className="-space-x-1 *:data-[slot=avatar]:ring-1">
        {people.map((person) => (
          <Avatar key={person.userId} className="size-[18px]">
            {person.avatar ? <AvatarImage alt="" src={person.avatar} /> : null}
            <AvatarFallback className="text-[0.5rem]">
              {initials(person.name)}
            </AvatarFallback>
          </Avatar>
        ))}
        {hidden > 0 ? (
          <AvatarGroupCount className="size-[18px] text-[0.5rem] ring-1">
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

/**
 * Time and model on the left, the people and team on the right, never wrapped.
 * The left never shrinks; on the right the label gives way before the faces.
 */
function RowMeta({ row, now }: { row: Row; now: number }) {
  const { people, models, modelCount, team, teamCount } = row.attribution
  const model = models[0]
  const label =
    teamCount > 1 ? `${teamCount} teams` : (team?.name ?? people[0]?.name)
  const mark = people.length ? (
    <ContributorStack {...row.attribution} />
  ) : team ? (
    <TeamMark team={team} />
  ) : null
  const iso = new Date(row.completedAt * 1000).toISOString()

  return (
    <div className="text-fg-muted mt-1 flex min-w-0 items-center justify-between gap-2 text-xs">
      <div className="flex shrink-0 items-center gap-1.5">
        <time dateTime={iso} title={iso} className="shrink-0 tabular-nums">
          {formatCompactRelativeTime(row.completedAt, now)}
        </time>
        {model ? (
          <span
            data-slot="row-model"
            className="flex shrink-0 items-center gap-1"
          >
            <ModelName
              modelKey={model.key}
              name={model.name}
              size={14}
              showEffort={false}
              className="shrink-0"
            />
            {modelCount > 1 ? (
              <span className="shrink-0">+{modelCount - 1}</span>
            ) : null}
          </span>
        ) : null}
      </div>
      {label ? (
        // A grid, so the narrowest this side gets is the mark without its label.
        <div
          className={cn(
            'grid flex-1 items-center justify-end gap-x-1.5',
            mark
              ? 'grid-cols-[auto_minmax(0,max-content)]'
              : 'grid-cols-[minmax(0,max-content)]'
          )}
        >
          {mark}
          <span data-slot="row-label" className="min-w-0 truncate">
            {label}
          </span>
        </div>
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

const markBoxClass =
  'bg-filled text-fg-muted inline-flex size-5 shrink-0 items-center justify-center rounded-md'

/** Goals and releases are told apart by their icon; work shows its project. */
function LeadingMark({ row }: { row: Row }) {
  if (row.type === 'goal' || row.type === 'release') {
    const Icon = row.type === 'goal' ? RectangleStackIcon : ArchiveBoxIcon
    return (
      <span
        role="img"
        aria-label={row.type === 'goal' ? 'Goal' : 'Release'}
        className={markBoxClass}
      >
        <Icon aria-hidden className="size-3.5" />
      </span>
    )
  }
  if (row.project)
    return (
      <ProjectMark
        name={row.project.name}
        identity={row.project.identity}
        className="size-5! rounded-md! text-[0.5rem]! [&_svg]:size-3.5"
      />
    )
  return (
    <span aria-hidden className={markBoxClass}>
      <HashtagIcon className="size-3.5" />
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
