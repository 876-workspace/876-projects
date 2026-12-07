'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Initiative } from '@876/projects/contracts'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Badge } from '@/design-system/primitives/badge'
import {
  HEALTH_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  initiativeHealthTone,
  initiativeStatusTone,
} from './initiative-display'

export type InitiativeListRow = {
  id: string
  name: string
  summary: string | null
  href: string
  status: Initiative['status']
  health: Initiative['health']
  priority: Initiative['priority']
  progressPercentage: number | null
  progressText: string
  ownerLabel: string
  hasOwner: boolean
  leadTeamLabel: string | null
  targetLabel: string | null
}

function isHealthException(health: Initiative['health']): boolean {
  return health === 'at-risk' || health === 'off-track'
}

function Progress({
  percentage,
  text,
}: {
  percentage: number | null
  text: string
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
          className="bg-fg/[0.08] h-1.5 w-16 shrink-0 overflow-hidden rounded-full"
        >
          <span
            className="bg-good block h-full rounded-full"
            style={{ width: `${percentage}%` }}
          />
        </span>
      )}
      <span className={percentage === null ? 'text-fg-muted' : 'tabular-nums'}>
        {text}
      </span>
    </span>
  )
}

/**
 * One pill per row (Console D06): exception health takes the pill; otherwise
 * a non-active status takes the pill. Normal states stay quiet text.
 */
function StatusCell({
  status,
  health,
}: {
  status: Initiative['status']
  health: Initiative['health']
}) {
  const label = STATUS_LABEL[status]
  if (status === 'active') {
    return <span className="text-fg-muted text-small">{label}</span>
  }
  if (isHealthException(health)) {
    return <span className="text-fg-body text-small">{label}</span>
  }
  return <Badge tone={initiativeStatusTone(status)}>{label}</Badge>
}

function HealthCell({ health }: { health: Initiative['health'] }) {
  const label = HEALTH_LABEL[health]
  if (!isHealthException(health)) {
    return <span className="text-fg-muted text-small">{label}</span>
  }
  return <Badge tone={initiativeHealthTone(health)}>{label}</Badge>
}

export function InitiativeListTable({
  rows,
  caption,
  foldStatus,
  foldHealth,
}: {
  rows: InitiativeListRow[]
  caption: string
  foldStatus: boolean
  foldHealth: boolean
}) {
  const router = useRouter()

  const columns = useMemo<ColumnDef<InitiativeListRow, unknown>[]>(() => {
    const cols: ColumnDef<InitiativeListRow, unknown>[] = [
      {
        id: 'initiative',
        accessorKey: 'name',
        enableSorting: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'max-w-0 min-w-56',
        } satisfies DataTableColumnMeta,
        header: 'Initiative',
        cell: ({ row }) => {
          const item = row.original
          return (
            <>
              <Link
                href={item.href}
                onClick={(event) => event.stopPropagation()}
                className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {item.name}
              </Link>
              {item.summary ? (
                <span className="ds-cell-meta text-fg-muted truncate">
                  {item.summary}
                </span>
              ) : null}
            </>
          )
        },
      },
    ]

    if (!foldStatus) {
      cols.push({
        id: 'status',
        accessorFn: (row) => STATUS_LABEL[row.status],
        enableSorting: false,
        meta: {
          mobile: foldHealth ? 'trailing' : 'meta',
        } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => (
          <StatusCell
            status={row.original.status}
            health={row.original.health}
          />
        ),
      })
    }

    if (!foldHealth) {
      cols.push({
        id: 'health',
        accessorFn: (row) => HEALTH_LABEL[row.health],
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Health',
        cell: ({ row }) => <HealthCell health={row.original.health} />,
      })
    }

    cols.push(
      {
        id: 'priority',
        accessorFn: (row) => PRIORITY_LABEL[row.priority],
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: 'Priority',
        cell: ({ row }) => {
          const priority = row.original.priority
          return (
            <span
              className={
                priority === 'urgent'
                  ? 'text-pink-fg text-small font-medium'
                  : priority === 'high'
                    ? 'text-amber-fg text-small font-medium'
                    : 'text-fg-muted text-small'
              }
            >
              {PRIORITY_LABEL[priority]}
            </span>
          )
        },
      },
      {
        id: 'progress',
        accessorKey: 'progressText',
        enableSorting: false,
        meta: {
          mobile: foldHealth && foldStatus ? 'trailing' : 'meta',
        } satisfies DataTableColumnMeta,
        header: 'Progress',
        cell: ({ row }) => (
          <Progress
            percentage={row.original.progressPercentage}
            text={row.original.progressText}
          />
        ),
      },
      {
        id: 'owner',
        accessorFn: (row) => (row.hasOwner ? row.ownerLabel : ''),
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-body',
        } satisfies DataTableColumnMeta,
        header: 'Owner',
        cell: ({ row }) => row.original.ownerLabel,
      },
      {
        id: 'leadTeam',
        accessorFn: (row) => row.leadTeamLabel ?? '',
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          cellClassName: 'text-fg-body',
        } satisfies DataTableColumnMeta,
        header: 'Lead Team',
        cell: ({ row }) => row.original.leadTeamLabel ?? '—',
      },
      {
        id: 'target',
        accessorFn: (row) => row.targetLabel ?? '',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          align: 'right',
          headerClassName: 'tabular-nums',
          cellClassName: 'text-fg-body tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Target',
        cell: ({ row }) => row.original.targetLabel ?? '—',
      }
    )

    return cols
  }, [foldHealth, foldStatus])

  return (
    <DataTable
      columns={columns}
      data={rows}
      caption={caption}
      getRowId={(row) => row.id}
      onRowClick={(row) => router.push(row.href)}
    />
  )
}
