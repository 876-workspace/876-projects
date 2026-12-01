import Link from 'next/link'
import type { Initiative, InitiativeRollup } from '@876/projects/contracts'

import { ChevronRight } from '@/components/ui/icons'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { StatusChip } from '@/design-system/data/status-dot'
import { formatPrecisionDate } from './initiative-display'
import {
  HEALTH_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  ageText,
  initiativeHealthTone,
  initiativeStatusTone,
  progressText,
} from './initiative-display'
import type { InitiativeGroupBucket } from './initiative-filters'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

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

function activeProjects(rollup: InitiativeRollup | undefined): number | null {
  if (!rollup) return null
  const h = rollup.activeProjectsHealth
  return h.onTrack + h.atRisk + h.offTrack + h.noUpdate
}

function isHealthException(health: Initiative['health']): boolean {
  return health === 'at-risk' || health === 'off-track'
}

function Progress({ rollup }: { rollup: InitiativeRollup | undefined }) {
  const text = progressText(rollup)
  const percentage = rollup?.percentage ?? null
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
function StatusCell({ item }: { item: Initiative }) {
  const label = STATUS_LABEL[item.status]
  if (item.status === 'active') {
    return <span className="text-fg-muted text-small">{label}</span>
  }
  if (isHealthException(item.health)) {
    return <span className="text-fg-body text-small">{label}</span>
  }
  return (
    <StatusChip hideNormalOnPhone tone={initiativeStatusTone(item.status)}>
      {label}
    </StatusChip>
  )
}

function HealthCell({ item }: { item: Initiative }) {
  const label = HEALTH_LABEL[item.health]
  if (!isHealthException(item.health)) {
    return <span className="text-fg-muted text-small">{label}</span>
  }
  return (
    <StatusChip tone={initiativeHealthTone(item.health)}>{label}</StatusChip>
  )
}

function MobileState({ initiative }: { initiative: Initiative }) {
  const healthExc = isHealthException(initiative.health)
  const statusLabel = STATUS_LABEL[initiative.status]
  const healthLabel = HEALTH_LABEL[initiative.health]
  if (healthExc) {
    return (
      <>
        <StatusChip tone={initiativeHealthTone(initiative.health)}>
          {healthLabel}
        </StatusChip>
        <span className="text-fg-muted text-caption">{statusLabel}</span>
      </>
    )
  }
  if (initiative.status !== 'active') {
    return (
      <>
        <StatusChip tone={initiativeStatusTone(initiative.status)}>
          {statusLabel}
        </StatusChip>
        <span className="text-fg-muted text-caption">{healthLabel}</span>
      </>
    )
  }
  return (
    <span className="text-fg-muted text-caption">
      {statusLabel} · {healthLabel}
    </span>
  )
}

export function InitiativeList({
  groups,
  rollups,
  latestUpdate,
  owners,
  teams,
  now,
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

        return (
          <section
            key={group.key}
            aria-label={group.label}
            className="projects-table-card"
          >
            {showGroupHeader || foldedNote ? (
              <header className="projects-table-card-header">
                <div className="min-w-0">
                  {showGroupHeader ? (
                    <h2 className="text-heading text-fg">
                      {group.label}{' '}
                      <span className="text-fg-muted font-normal">
                        {group.items.length}
                      </span>
                    </h2>
                  ) : null}
                  {foldedNote ? (
                    <p
                      className={
                        showGroupHeader
                          ? 'text-small text-fg-muted'
                          : 'text-fg-muted text-caption'
                      }
                    >
                      {foldedNote}
                    </p>
                  ) : null}
                </div>
              </header>
            ) : null}

            <div className="hidden overflow-x-auto sm:block">
              <table className="projects-table">
                <caption className="sr-only">{group.label}</caption>
                <thead>
                  <tr>
                    <th scope="col">Initiative</th>
                    {!foldStatus ? <th scope="col">Status</th> : null}
                    {!foldHealth ? <th scope="col">Health</th> : null}
                    <th scope="col">Priority</th>
                    <th scope="col">Progress</th>
                    <th scope="col">Owner</th>
                    <th scope="col">Lead Team</th>
                    <th scope="col" className="projects-numeric">
                      Target
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {group.items.map((item) => (
                    <ProjectsTableRow
                      key={item.id}
                      href={`/initiatives/${item.id}`}
                    >
                      <td className="max-w-0 min-w-56">
                        <Link
                          href={`/initiatives/${item.id}`}
                          className="projects-cell-title focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {item.name}
                        </Link>
                        {item.summary ? (
                          <span className="projects-cell-meta">
                            {item.summary}
                          </span>
                        ) : null}
                      </td>
                      {!foldStatus ? (
                        <td>
                          <StatusCell item={item} />
                        </td>
                      ) : null}
                      {!foldHealth ? (
                        <td>
                          <HealthCell item={item} />
                        </td>
                      ) : null}
                      <td
                        className={
                          item.priority === 'urgent'
                            ? 'text-pink-fg text-small font-medium'
                            : item.priority === 'high'
                              ? 'text-amber-fg text-small font-medium'
                              : 'text-fg-muted text-small'
                        }
                      >
                        {PRIORITY_LABEL[item.priority]}
                      </td>
                      <td>
                        <Progress rollup={rollups.get(item.id)} />
                      </td>
                      <td className="text-fg-body">{ownerOf(item)}</td>
                      <td className="text-fg-body">
                        {item.leadTeamId
                          ? (teams[item.leadTeamId] ?? 'Unknown')
                          : '—'}
                      </td>
                      <td className="projects-numeric text-fg-body">
                        {item.targetDate
                          ? formatPrecisionDate(
                              item.targetDate,
                              item.targetDatePrecision
                            )
                          : '—'}
                      </td>
                    </ProjectsTableRow>
                  ))}
                </tbody>
              </table>
            </div>

            <ul
              className="divide-divider divide-y sm:hidden"
              aria-label={`${group.label} cards`}
            >
              {group.items.map((item) => {
                const rollup = rollups.get(item.id)
                const active = activeProjects(rollup)
                return (
                  <li key={item.id}>
                    <Link
                      href={`/initiatives/${item.id}`}
                      data-testid="initiative-card"
                      className="focus-visible:outline-info hover:bg-hover flex min-h-11 items-center justify-between gap-3 px-4 py-3 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="text-fg truncate text-[0.9375rem] font-medium">
                          {item.name}
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          <MobileState initiative={item} />
                        </span>
                        <Progress rollup={rollup} />
                        <dl className="text-fg-muted text-caption grid grid-cols-2 gap-x-3 gap-y-0.5">
                          <div>
                            <dt className="sr-only">Owner</dt>
                            <dd>{ownerOf(item)}</dd>
                          </div>
                          <div>
                            <dt className="sr-only">Target date</dt>
                            <dd>
                              Target{' '}
                              {item.targetDate
                                ? formatPrecisionDate(
                                    item.targetDate,
                                    item.targetDatePrecision
                                  )
                                : 'not set'}
                            </dd>
                          </div>
                          <div>
                            <dt className="sr-only">Active Projects</dt>
                            <dd>
                              {active === null
                                ? 'Active Projects unknown'
                                : `${active} active ${active === 1 ? 'Project' : 'Projects'}`}
                            </dd>
                          </div>
                          <div>
                            <dt className="sr-only">Latest Update</dt>
                            <dd>
                              {ageText(latestUpdate.get(item.id) ?? null, now)}
                            </dd>
                          </div>
                        </dl>
                      </div>
                      <ChevronRight
                        aria-hidden="true"
                        className="text-fg-muted size-4 shrink-0"
                      />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
