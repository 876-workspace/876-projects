'use client'

import type { ReactNode } from 'react'
import type { UpdateListRow } from '@876/projects/contracts'

import { formatDate } from '@/features/projects/format-date'
import { formatProjectHealth } from '@/features/projects/status-badges'
import { projectHealthTone } from '@/features/projects/status-tones'
import { FollowUpdateSubject } from '@/features/projects/updates/update-feed-controls'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import { DateCell, PersonCell, RecordName, StatusCell } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

/** A published update has a page; a draft is written on its project. */
const updateHref = (update: UpdateListRow) =>
  update.publishedAt === null
    ? update.subjectType === 'project'
      ? `/projects/${encodeURIComponent(update.subjectId)}/updates`
      : `/initiatives/${encodeURIComponent(update.subjectId)}`
    : `/project-updates/${encodeURIComponent(update.id)}`

type Health = Parameters<typeof formatProjectHealth>[0]
const healthOf = ({ health }: UpdateListRow) => ({
  label: formatProjectHealth(health as Health),
  tone: projectHealthTone(health as Health),
})

const definition: ListDefinition<UpdateListRow> = {
  copy: {
    section: 'Project updates',
    noun: 'updates',
    empty: {
      title: 'No updates yet',
      description:
        'Updates from projects and initiatives show here once someone writes one.',
    },
    noResults: { title: 'No updates match' },
    error: { title: 'Updates could not be loaded' },
  },
  searchPlaceholder: 'Search updates…',
  href: updateHref,
  columns: (context) => ({
    subject: {
      cell: (update) => (
        <span className="flex min-w-0 items-start justify-between gap-2">
          <RecordName
            name={update.subjectName}
            href={updateHref(update)}
            detail={update.subjectType === 'project' ? 'Project' : 'Initiative'}
          />
          <FollowUpdateSubject {...update} />
        </span>
      ),
    },
    excerpt: {
      cell: ({ excerpt }) => (
        <span className="line-clamp-2 break-words whitespace-normal">
          {excerpt}
        </span>
      ),
    },
    health: { cell: (update) => <StatusCell {...healthOf(update)} /> },
    status: {
      cell: ({ publishedAt }) =>
        publishedAt === null ? (
          <StatusCell label="Draft" tone="warning" />
        ) : (
          <span className="text-fg-muted">Published</span>
        ),
    },
    author: {
      cell: ({ authorUserId }) => <PersonCell id={authorUserId} {...context} />,
    },
    publishedAt: {
      cell: ({ publishedAt }) => <DateCell value={publishedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: ({ people }) => ({
    label: (update) => `Open the update from ${update.subjectName}`,
    primary: ({ subjectName }) => subjectName,
    secondary: (update) => [
      update.publishedAt === null ? 'Draft' : null,
      healthOf(update).label,
      update.authorUserId ? personLabel(people, update.authorUserId, '') : null,
      update.excerpt,
    ],
    meta: ({ publishedAt, createdAt }) => formatDate(publishedAt ?? createdAt),
  }),
  groupValue: (update, field) => {
    switch (field) {
      case 'status':
        return update.publishedAt === null ? 'draft' : 'published'
      case 'health':
        return update.health
      case 'about':
        return update.subjectType
      case 'author':
        return update.authorUserId
      default:
        return null
    }
  },
  groupLabel: (update, field, { people }) =>
    field === 'author'
      ? personLabel(people, update.authorUserId, 'No author')
      : undefined,
}

export function UpdatesList({
  served,
  children,
}: {
  served: ServedRows<ListPage<UpdateListRow>>
  children?: ReactNode
}) {
  return (
    <ListSection definition={definition} served={served}>
      {children}
    </ListSection>
  )
}
