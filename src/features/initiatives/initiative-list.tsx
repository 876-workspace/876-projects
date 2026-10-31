import Link from 'next/link'
import type { Initiative, InitiativeRollup } from '@876/projects/contracts'

import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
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

function Chips({ initiative }: { initiative: Initiative }) {
  return (
    <>
      <StatusChip tone={initiativeStatusTone(initiative.status)}>
        {STATUS_LABEL[initiative.status]}
      </StatusChip>
      <StatusChip tone={initiativeHealthTone(initiative.health)}>
        {HEALTH_LABEL[initiative.health]}
      </StatusChip>
    </>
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
      <ProjectsEmptyState
        title="No Initiatives match"
        description="Change the view or filters, or create an Initiative."
        action={emptyAction}
      />
    )

  const ownerOf = (item: Initiative) =>
    item.ownerUserId
      ? (owners[item.ownerUserId] ?? 'Former member')
      : 'No owner'

  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <section
          key={group.key}
          aria-label={group.label}
          className="projects-table-card"
        >
          {groups.length > 1 || group.key !== 'all' ? (
            <h2 className="projects-card-title px-3 pt-3">
              {group.label}{' '}
              <span className="text-fg-muted font-normal">
                {group.items.length}
              </span>
            </h2>
          ) : null}

          <div className="hidden overflow-x-auto sm:block">
            <table className="projects-table">
              <caption className="sr-only">{group.label}</caption>
              <thead>
                <tr>
                  <th scope="col">Initiative</th>
                  <th scope="col">Status</th>
                  <th scope="col">Health</th>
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
                  <tr key={item.id}>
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
                    <td>
                      <StatusChip tone={initiativeStatusTone(item.status)}>
                        {STATUS_LABEL[item.status]}
                      </StatusChip>
                    </td>
                    <td>
                      <StatusChip tone={initiativeHealthTone(item.health)}>
                        {HEALTH_LABEL[item.health]}
                      </StatusChip>
                    </td>
                    <td className="text-fg-body">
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul
            className="flex flex-col gap-2 p-2 sm:hidden"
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
                    className="border-line focus-visible:outline-info flex min-h-11 flex-col gap-2 rounded-lg border p-3 focus-visible:outline-2"
                  >
                    <span className="projects-cell-title">{item.name}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      <Chips initiative={item} />
                    </span>
                    <Progress rollup={rollup} />
                    <dl className="text-fg-muted text-caption grid grid-cols-2 gap-x-3 gap-y-1">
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
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
