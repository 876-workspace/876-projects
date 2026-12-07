import type { Initiative, InitiativeRollup } from '@876/projects/contracts'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import {
  HEALTH_LABEL,
  STATUS_LABEL,
  formatPrecisionDate,
  progressText,
} from './initiative-display'
import type { InitiativeGroupBucket } from './initiative-filters'
import {
  InitiativeListTable,
  type InitiativeListRow,
} from './initiative-list-table'

export type InitiativeListProps = {
  groups: readonly InitiativeGroupBucket[]
  rollups: ReadonlyMap<string, InitiativeRollup>
  /** Latest published Update time per Initiative; absent means none. */
  latestUpdate: ReadonlyMap<string, number>
  owners: Readonly<Record<string, string>>
  teams: Readonly<Record<string, string>>
  now: number
  emptyAction?: React.ReactNode
}

export function InitiativeList({
  groups,
  rollups,
  owners,
  teams,
  emptyAction,
}: InitiativeListProps) {
  const total = groups.reduce((sum, group) => sum + group.items.length, 0)
  if (total === 0)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No Initiatives match</EmptyTitle>
          <EmptyDescription>
            Change the view or filters, or create an Initiative.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{emptyAction}</EmptyContent>
      </Empty>
    )

  const ownerOf = (item: Initiative) =>
    item.ownerUserId
      ? (owners[item.ownerUserId] ?? 'Former member')
      : 'No owner'

  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => {
        const uniqueStatuses = new Set(group.items.map((i) => i.status))
        const uniqueHealths = new Set(group.items.map((i) => i.health))
        const foldStatus = group.items.length >= 2 && uniqueStatuses.size === 1
        const foldHealth = group.items.length >= 2 && uniqueHealths.size === 1
        const foldedNote = [
          foldStatus && group.items[0]
            ? `All ${STATUS_LABEL[group.items[0].status]}`
            : null,
          foldHealth && group.items[0]
            ? `All ${HEALTH_LABEL[group.items[0].health]}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
        const showGroupHeader = groups.length > 1 || group.key !== 'all'

        const rows: InitiativeListRow[] = group.items.map((item) => {
          const rollup = rollups.get(item.id)
          return {
            id: item.id,
            name: item.name,
            summary: item.summary,
            href: `/initiatives/${item.id}`,
            status: item.status,
            health: item.health,
            priority: item.priority,
            progressPercentage: rollup?.percentage ?? null,
            progressText: progressText(rollup),
            ownerLabel: ownerOf(item),
            hasOwner: Boolean(item.ownerUserId),
            leadTeamLabel: item.leadTeamId
              ? (teams[item.leadTeamId] ?? 'Unknown')
              : null,
            targetLabel: item.targetDate
              ? formatPrecisionDate(item.targetDate, item.targetDatePrecision)
              : null,
          }
        })

        return (
          <Card
            key={group.key}
            aria-label={group.label}
            className={showGroupHeader || foldedNote ? undefined : 'py-2'}
          >
            {showGroupHeader || foldedNote ? (
              <CardHeader>
                {showGroupHeader ? (
                  <CardTitle role="heading" aria-level={2}>
                    {group.label}{' '}
                    <span className="text-fg-muted font-normal">
                      {group.items.length}
                    </span>
                  </CardTitle>
                ) : null}
                {foldedNote ? (
                  <CardDescription>{foldedNote}</CardDescription>
                ) : null}
              </CardHeader>
            ) : null}

            <CardContent className="px-0">
              <InitiativeListTable
                rows={rows}
                caption={group.label}
                foldStatus={foldStatus}
                foldHealth={foldHealth}
              />
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
