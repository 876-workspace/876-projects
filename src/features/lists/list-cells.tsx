'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import type { WorkProgress } from '@876/projects/contracts'
import { projectInitials } from '@876/projects/project-identity'

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import { ProjectMark } from '@/features/projects/project-mark'
import type { StatusTone } from '@/features/projects/status-tones'
import { personLabel } from '@/lib/people/display'

import type { ListRowContext } from './list-types'

const LINK =
  'rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)'

export const NONE = <span className="text-fg-muted">—</span>

/** A record's name, which opens it, over one quiet line about it. */
export function RecordName({
  name,
  href,
  mark,
  detail,
}: {
  name: string
  href?: string
  mark?: ReactNode
  detail?: ReactNode
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {mark}
      <span className="min-w-0 flex-1">
        {href ? (
          <Link href={href} className={`text-fg ${LINK}`}>
            {name}
          </Link>
        ) : (
          <span className="text-fg">{name}</span>
        )}
        {detail ? (
          <span className="text-fg-muted text-caption block truncate">
            {detail}
          </span>
        ) : null}
      </span>
    </span>
  )
}

/** A person by picture and name; never by ID. */
export function PersonCell({
  id,
  people,
  avatars,
  empty = '—',
}: ListRowContext & { id: string | null | undefined; empty?: string }) {
  if (!id) return <span className="text-fg-muted">{empty}</span>
  const name = personLabel(people, id, empty)
  const picture = avatars[id]
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm" className="size-5" aria-hidden="true">
        {picture ? <AvatarImage src={picture} alt="" /> : null}
        <AvatarFallback className="text-[9px]">
          {projectInitials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 truncate">{name}</span>
    </span>
  )
}

/**
 * A team or project beside a row, by mark and name. The name is missing when
 * the caller may not read that record, and the cell says only that.
 */
export function RelatedCell({
  id,
  name,
  href,
  hidden,
}: {
  id: string | null | undefined
  name: string | null
  href?: string
  /** What to say about a record the caller may not read. */
  hidden: string
}) {
  if (!id) return NONE
  if (name === null) return <span className="text-fg-muted">{hidden}</span>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="flex">
        <ProjectMark name={name} className="size-5 rounded-md text-[9px]" />
      </span>
      {href ? (
        <Link href={href} className={`min-w-0 truncate ${LINK}`}>
          {name}
        </Link>
      ) : (
        <span className="min-w-0 truncate">{name}</span>
      )}
    </span>
  )
}

export const TeamCell = ({
  id,
  name,
}: {
  id: string | null | undefined
  name: string | null
}) => <RelatedCell id={id} name={name} hidden="Private team" />

export const ProjectCell = ({
  id,
  name,
}: {
  id: string | null | undefined
  name: string | null
}) => (
  <RelatedCell
    id={id}
    name={name}
    href={id ? `/projects/${encodeURIComponent(id)}` : undefined}
    hidden="Private project"
  />
)

export const DateCell = ({ value }: { value: number | null }) =>
  value === null ? NONE : <>{formatDate(value)}</>

/** Work done, as a bar and in words. Nothing to do yet is not 0%. */
export function ProgressCell({
  percentage,
  label,
}: {
  percentage: number | null
  label: string
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {percentage === null ? null : (
        <span
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percentage)}
          className="bg-fg/[0.08] h-1.5 w-14 shrink-0 overflow-hidden rounded-full"
        >
          <span
            className="bg-good block h-full rounded-full"
            style={{ width: `${percentage}%` }}
          />
        </span>
      )}
      <span
        className={
          percentage === null
            ? 'text-fg-muted truncate'
            : 'truncate tabular-nums'
        }
      >
        {label}
      </span>
    </span>
  )
}

export const workLabel = ({ completed, total }: WorkProgress) =>
  total === 0 ? 'No issues' : `${completed} of ${total}`

export const WorkProgressCell = ({ progress }: { progress: WorkProgress }) => (
  <ProgressCell
    percentage={
      progress.total === 0 ? null : (progress.completed / progress.total) * 100
    }
    label={workLabel(progress)}
  />
)

export const StatusCell = ({
  label,
  tone,
}: {
  label: string
  tone: StatusTone
}) => <Badge tone={tone}>{label}</Badge>

/** Health stands out only when something is wrong. */
export function HealthCell({
  health,
  label,
  tone,
}: {
  health: string
  label: string
  tone: StatusTone
}) {
  return health === 'at-risk' || health === 'off-track' ? (
    <Badge tone={tone}>{label}</Badge>
  ) : (
    <span className="text-fg-muted">{label}</span>
  )
}
