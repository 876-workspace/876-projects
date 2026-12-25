'use client'

import Link from 'next/link'
import type { VerificationListRow } from '@876/projects/contracts'

import { runLabel } from '@/features/delivery/lib/run-label'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  choiceLabel,
  DateCell,
  IssueCell,
  NONE,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const label = (field: 'status' | 'kind', value: string) =>
  choiceLabel('projects.verification', field, value)

const TONES: Record<VerificationListRow['status'], StatusTone> = {
  pending: 'info',
  passed: 'positive',
  failed: 'negative',
  waived: 'neutral',
  skipped: 'neutral',
}

/** A check opens its run, and a criterion the Issue that states it. */
const recordHref = ({ kind, issue, run }: VerificationListRow) =>
  kind === 'check' && run
    ? `/runs/${encodeURIComponent(run.id)}`
    : issue
      ? `/issues/${encodeURIComponent(issue.identifier)}`
      : undefined

const definition: ListDefinition<VerificationListRow> = {
  copy: {
    section: 'Verification',
    noun: 'criteria and checks',
    empty: {
      title: 'Nothing to verify yet',
      description:
        'Acceptance criteria of issues and the checks of their runs show here.',
      // The view's heading is "Waiting", which does not read after "No".
      narrowedTitle: 'No verification waiting',
    },
    noResults: { title: 'No criteria or checks match' },
    error: { title: 'Verification could not be loaded' },
  },
  searchPlaceholder: 'Search criteria and checks…',
  columns: () => ({
    title: {
      cell: (row) => (
        <RecordName
          name={row.title}
          href={recordHref(row)}
          detail={
            row.externalUrl ? (
              <a
                href={row.externalUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                Open the result
              </a>
            ) : null
          }
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell label={label('status', status)} tone={TONES[status]} />
      ),
    },
    kind: {
      cell: ({ kind }) => label('kind', kind),
      cellClassName: 'text-fg-muted',
    },
    issue: { cell: ({ issue }) => <IssueCell issue={issue} /> },
    run: {
      cell: ({ run, kind }) =>
        run ? (
          <Link
            href={`/runs/${encodeURIComponent(run.id)}`}
            title={kind === 'check' ? undefined : 'The newest run of the issue'}
            className="block truncate hover:underline"
          >
            {runLabel(run)}
          </Link>
        ) : (
          NONE
        ),
    },
    updated: {
      cell: ({ updatedAt }) => <DateCell value={updatedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => title,
    primary: ({ title }) => title,
    secondary: ({ status, kind, issue }) => [
      label('status', status),
      label('kind', kind),
      issue?.identifier,
    ],
    meta: ({ updatedAt }) => formatDate(updatedAt),
  }),
  groupValue: (row, field) =>
    field === 'status' ? row.status : field === 'kind' ? row.kind : null,
}

export function VerificationList({
  served,
}: {
  served: ServedRows<ListPage<VerificationListRow>>
}) {
  return <ListSection definition={definition} served={served} />
}
