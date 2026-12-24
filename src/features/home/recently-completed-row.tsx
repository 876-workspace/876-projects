'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import {
  createIssueFilter,
  encodeIssueFilterParam,
  type RecentlyCompleted,
} from '@876/projects/contracts'
import { ModelName } from '@/ai/catalog/model-name'
import { ExclamationCircleIcon } from '@/components/ui/icons'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import { ProjectMark } from '@/features/projects/project-mark'

type Row = RecentlyCompleted['rows'][number]
type Rollup = Extract<Row, { type: 'rollup' }>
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

function IssueLink({ issue }: { issue: Issue }) {
  return (
    <Link
      href={`/issues/${encodeURIComponent(issue.identifier)}`}
      className="text-fg line-clamp-2 min-w-0 text-sm leading-snug font-semibold break-words hover:underline"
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
      <AvatarGroup className="-space-x-1.5">
        {people.map((person) => (
          <Avatar key={person.userId} className="size-[18px]">
            {person.avatar ? <AvatarImage alt="" src={person.avatar} /> : null}
            <AvatarFallback className="text-[0.5rem]">
              {initials(person.name)}
            </AvatarFallback>
          </Avatar>
        ))}
        {hidden > 0 ? (
          <AvatarGroupCount className="size-[18px] text-[0.5rem]">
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

/** Time and model on the left, the people and team on the right, never wrapped. */
function RowMeta({ row, now }: { row: Row; now: number }) {
  const { people, models, modelCount, team, teamCount } = row.attribution
  const model = models[0]
  const label =
    teamCount > 1 ? `${teamCount} teams` : (team?.name ?? people[0]?.name)
  const iso = new Date(row.completedAt * 1000).toISOString()

  return (
    <div className="text-fg-muted mt-1 flex min-w-0 items-center justify-between gap-2 text-xs">
      <div className="flex min-w-0 items-center gap-1.5">
        <time dateTime={iso} title={iso} className="shrink-0 tabular-nums">
          {formatCompactRelativeTime(row.completedAt, now)}
        </time>
        {model ? (
          <span className="flex min-w-0 items-center gap-1">
            <ModelName
              modelKey={model.key}
              name={model.name}
              size={14}
              showEffort={false}
            />
            {modelCount > 1 ? (
              <span className="shrink-0">+{modelCount - 1}</span>
            ) : null}
          </span>
        ) : null}
      </div>
      {label ? (
        // Shrinks far faster than the left side, down to room for the faces.
        <div className="flex min-w-14 shrink-[999] items-center justify-end gap-1.5">
          {people.length ? (
            <ContributorStack {...row.attribution} />
          ) : team ? (
            <TeamMark team={team} />
          ) : null}
          <span className="min-w-0 truncate">{label}</span>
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

export function RecentlyCompletedRow({ row, now }: { row: Row; now: number }) {
  const [open, setOpen] = useState(false)
  const expandedId = useId()
  const project = row.project

  return (
    <li className="min-w-0 px-3 py-2.5">
      <div className="flex min-w-0 items-start gap-2">
        {project ? (
          <ProjectMark
            name={project.name}
            identity={project.identity}
            className="size-5! rounded-md! text-[0.5rem]! [&_svg]:size-3.5"
          />
        ) : (
          <span
            aria-hidden
            className="bg-filled text-fg-muted inline-flex size-5 shrink-0 items-center justify-center rounded-md"
          >
            <ExclamationCircleIcon className="size-3.5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          {row.type === 'issue' ? (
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
