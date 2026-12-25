'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import type { ReleaseListRow } from '@876/projects/contracts'

import type { DataTableBulkAction } from '@/design-system/data/data-table-action-bar'
import { formatDate } from '@/features/projects/format-date'
import { ReleaseCompare } from '@/features/projects/releases/release-compare'
import {
  deriveHotfixCommitsNotOnMain,
  releaseStatusTone,
} from '@/features/projects/releases/release-helpers'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  choiceLabel,
  DateCell,
  NONE,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const base = ({ projectId }: ReleaseListRow) =>
  `/projects/${encodeURIComponent(projectId)}/releases`
const releaseHref = (release: ReleaseListRow) =>
  `${base(release)}/${encodeURIComponent(release.id)}`

const statusOf = ({ status }: ReleaseListRow) => ({
  label: choiceLabel('projects.releases', 'status', status),
  tone: releaseStatusTone(status),
})

function hotfixLabel(release: ReleaseListRow) {
  const commits = deriveHotfixCommitsNotOnMain(release)
  return commits === null
    ? null
    : `Hotfix: ${commits} ${commits === 1 ? 'commit' : 'commits'} not on main`
}

const definition: ListDefinition<ReleaseListRow> = {
  copy: {
    section: 'Releases',
    noun: 'releases',
    empty: {
      title: 'Nothing released yet',
      description:
        'Releases show here once a unit is prepared, from this page or with “eight76 release prepare”.',
    },
    noResults: { title: 'No releases match' },
    error: { title: 'Releases could not be loaded' },
  },
  searchPlaceholder: 'Search releases by version, name or tag…',
  href: releaseHref,
  columns: () => ({
    version: {
      cell: (release) => (
        <RecordName
          name={release.version}
          href={releaseHref(release)}
          detail={hotfixLabel(release)}
        />
      ),
    },
    status: { cell: (release) => <StatusCell {...statusOf(release)} /> },
    unit: {
      cell: (release) => (
        <Link
          href={`${base(release)}/units/${encodeURIComponent(release.releaseUnitId)}`}
          className="block truncate hover:underline"
        >
          {release.unitName}
        </Link>
      ),
    },
    channel: {
      cell: ({ channel }) =>
        choiceLabel('projects.releases', 'channel', channel),
      cellClassName: 'text-fg-muted',
    },
    releaseDate: {
      cell: ({ releaseDate }) => <DateCell value={releaseDate} />,
      cellClassName: 'tabular-nums',
    },
    released: {
      cell: ({ releasedAt }) => <DateCell value={releasedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    production: {
      cell: ({ production }) =>
        production.length === 0 ? (
          NONE
        ) : (
          <span className="text-good-fg">{production.join(', ')}</span>
        ),
    },
    changes: {
      cell: ({ changeCount }) => changeCount,
      cellClassName: 'tabular-nums',
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ unitName, version }) => `Open ${unitName} ${version}`,
    primary: ({ version }) => version,
    secondary: (release) => [
      statusOf(release).label,
      release.unitName,
      release.production.length > 0 ? 'In production' : null,
      hotfixLabel(release),
    ],
    meta: ({ releasedAt, createdAt }) => formatDate(releasedAt ?? createdAt),
  }),
  groupValue: (release, field) => {
    if (field === 'status') return release.status
    if (field === 'channel') return release.channel
    return field === 'unit' ? release.releaseUnitId : null
  },
  groupLabel: (release, field) =>
    field === 'unit' ? release.unitName : undefined,
}

export function ReleasesList({
  served,
  children,
}: {
  served: ServedRows<ListPage<ReleaseListRow>>
  /** What waits for the next release, over the list. */
  children?: ReactNode
}) {
  const [compared, setCompared] = useState<ReleaseListRow[] | null>(null)
  const withCompare = useMemo<ListDefinition<ReleaseListRow>>(() => {
    const compare: DataTableBulkAction<ReleaseListRow> = {
      id: 'releases.compare',
      label: 'Compare',
      onSelect(rows) {
        const [first, second] = rows
        if (rows.length === 2 && first!.releaseUnitId === second!.releaseUnitId)
          setCompared(rows)
        else toast.error('Choose two releases of the same unit to compare')
      },
    }
    return { ...definition, bulkActions: [compare] }
  }, [])
  return (
    <>
      <ListSection definition={withCompare} served={served}>
        {children}
      </ListSection>
      {compared ? (
        <ReleaseCompare
          key={compared.map(({ id }) => id).join()}
          releases={compared}
          unitName={compared[0]!.unitName}
          onClose={() => setCompared(null)}
        />
      ) : null}
    </>
  )
}
