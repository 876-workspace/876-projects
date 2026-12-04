import type { InitiativeRollup } from '@876/projects/contracts'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveListView } from '@/lib/personalization/list-view'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

import { InitiativeFilterBar, type FilterSpec } from './initiative-filter-bar'
import {
  DEFAULT_VIEWS,
  GROUP_OPTIONS,
  INITIATIVE_STATUS_VIEWS,
  SORT_OPTIONS,
  TARGET_OPTIONS,
  groupInitiatives,
  matchesFilters,
  resolveList,
  savedViewToView,
  sortInitiatives,
  toServerQuery,
} from './initiative-filters'
import { InitiativeList } from './initiative-list'
import { HEALTH_LABEL, PRIORITY_LABEL } from './initiative-display'
import { toSearchParams } from '@/components/patterns/filter-href'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

type Params = Readonly<Record<string, string | string[] | undefined>>

const ANY = { value: 'all', label: 'Any' }
/** The rollup endpoint accepts at most 50 ids per call. */
const PAGE_SIZE = 50

function options<T extends string>(labels: Record<T, string>) {
  return [
    ANY,
    ...(Object.entries(labels) as Array<[T, string]>).map(([value, label]) => ({
      value,
      label,
    })),
  ]
}

export async function InitiativesData({
  params,
  canEdit,
}: {
  params: Params
  canEdit: boolean
}) {
  const { orgId, userId } = await requireProjectsContext()
  const query = toSearchParams(params)
  const explicitStatus = query.get('status') ?? undefined
  const viewId = query.get('view')
  const cursor = query.get('cursor') ?? undefined
  const statusView = await resolveListView(
    'initiatives.status',
    explicitStatus,
    INITIATIVE_STATUS_VIEWS,
    'active'
  )
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)

  const [
    viewsResult,
    members,
    teamsResult,
    labelsResult,
    projectsResult,
    parentsResult,
  ] = await Promise.all([
    projects.savedViews.list(orgId, { subjectType: 'initiative' }),
    loadMemberLabels(orgId),
    membershipId
      ? projects.teams.list(orgId, {}, { actorMembershipId: membershipId })
      : Promise.resolve(null),
    projects.labels.list(orgId),
    projects.projects.list(orgId, { limit: 100 }),
    projects.initiatives.list(orgId, { limit: 100 }),
  ])

  const views = [
    ...DEFAULT_VIEWS,
    ...(viewsResult.data?.data ?? []).map(savedViewToView),
  ]
  const selectedView = views.find(
    (view) => view.id !== 'active' && view.id === viewId
  )
  const resolved = resolveList(
    explicitStatus !== undefined || !selectedView
      ? { ...params, status: statusView.value }
      : params,
    views,
    userId
  )
  // eslint-disable-next-line react-hooks/purity -- request-time capture in Server Component
  const now = Math.floor(Date.now() / 1000)

  const listResult = await projects.initiatives.list(orgId, {
    ...toServerQuery(resolved.filters, now),
    limit: PAGE_SIZE,
    startingAfter: cursor,
  })
  const loaded = listResult.data?.data ?? []
  const last = loaded.at(-1)
  const href = (after?: string) => {
    const next = new URLSearchParams(query)
    if (after) next.set('cursor', after)
    else next.delete('cursor')
    return next.size ? `/initiatives?${next}` : '/initiatives'
  }
  const items = loaded.filter((item) => matchesFilters(item, resolved.filters))
  const ids = items.map((item) => item.id)

  // One batch call for every rollup on the page; Updates are one cheap read each.
  const [rollupResult, latest] = await Promise.all([
    ids.length ? projects.initiatives.rollups(orgId, ids) : null,
    Promise.all(
      ids.map(async (id) => {
        const result = await projects.initiatives.updates.list(orgId, id, {
          limit: 1,
        })
        return [id, result.data?.data[0]?.publishedAt ?? null] as const
      })
    ),
  ])
  const rollups = new Map<string, InitiativeRollup>(
    (rollupResult?.data?.data ?? []).map((rollup) => [
      rollup.initiativeId,
      rollup,
    ])
  )
  const latestUpdate = new Map(
    latest.filter(
      (entry): entry is readonly [string, number] => entry[1] !== null
    )
  )

  const teamRows = (teamsResult?.data?.data ?? []).filter(
    (team) => team.status === 'active'
  )
  const teams = Object.fromEntries(teamRows.map((team) => [team.id, team.name]))
  const sorted = sortInitiatives(items, resolved.sort, rollups)
  const groups = groupInitiatives(sorted, resolved.group, {
    owners: members.labels,
    teams,
  })

  const f = resolved.filters
  const first = (values: string[]) => (values.length === 1 ? values[0]! : 'all')
  const specs: FilterSpec[] = [
    {
      param: 'health',
      label: 'Health',
      value: first(f.health),
      options: options(HEALTH_LABEL).filter((o) => o.value !== 'no-signal'),
    },
    {
      param: 'priority',
      label: 'Priority',
      value: first(f.priority),
      options: options(PRIORITY_LABEL),
    },
    {
      param: 'owner',
      label: 'Owner',
      value: f.owner.length === 1 ? f.owner[0]! : 'all',
      options: [
        ANY,
        { value: 'me', label: 'Me' },
        ...(members.memberOptions ?? []).map((m) => ({
          value: m.userId,
          label: m.label,
        })),
      ],
    },
    {
      param: 'team',
      label: 'Lead Team',
      value: first(f.team),
      options: [
        ANY,
        ...teamRows.map((team) => ({ value: team.id, label: team.name })),
      ],
    },
    {
      param: 'label',
      label: 'Label',
      value: f.label ?? 'all',
      options: [
        ANY,
        ...(labelsResult.data?.data ?? []).map((l) => ({
          value: l.id,
          label: l.name,
        })),
      ],
    },
    {
      param: 'project',
      label: 'Project',
      value: f.project ?? 'all',
      options: [
        ANY,
        ...(projectsResult.data?.data ?? []).map((p) => ({
          value: p.id,
          label: p.name,
        })),
      ],
    },
    {
      param: 'parent',
      label: 'Parent',
      value: f.parent ?? 'all',
      options: [
        ANY,
        { value: 'none', label: 'Top level only' },
        ...(parentsResult.data?.data ?? []).map((p) => ({
          value: p.id,
          label: p.name,
        })),
      ],
    },
    {
      param: 'target',
      label: 'Target date',
      value: f.target,
      options: TARGET_OPTIONS.map((o) => ({ ...o })),
    },
  ]
  const display: FilterSpec[] = [
    {
      param: 'group',
      label: 'Group by',
      value: resolved.group,
      options: GROUP_OPTIONS.map((o) => ({ ...o })),
    },
    {
      param: 'sort',
      label: 'Sort by',
      value: resolved.sort,
      options: SORT_OPTIONS.map((o) => ({ ...o })),
    },
  ]

  const error =
    viewsResult.error ??
    listResult.error ??
    rollupResult?.error ??
    members.error ??
    null
  const savedFilters: Record<string, unknown> = { v: 1 }
  if (f.status.length) savedFilters.status = f.status
  if (f.health.length) savedFilters.health = f.health
  if (f.priority.length) savedFilters.priority = f.priority
  if (f.owner.length) savedFilters.ownerUserId = f.owner
  if (f.team.length) savedFilters.leadTeamId = f.team
  if (f.label) savedFilters.labelId = [f.label]
  if (f.q) savedFilters.q = f.q

  return (
    <div className="flex flex-col">
      <InitiativeFilterBar
        sections={[
          { label: 'Status', views: INITIATIVE_STATUS_VIEWS },
          {
            label: 'Other views',
            views: views
              .filter((view) => view.saved || !view.filters.status)
              .map((view) => ({
                value: view.id,
                label: view.label,
                href: `/initiatives?view=${encodeURIComponent(view.id)}`,
              })),
          },
        ]}
        activeViewId={
          explicitStatus !== undefined
            ? statusView.value
            : (selectedView?.id ?? statusView.value)
        }
        preference={statusView.preference}
        search={f.q ?? ''}
        filters={specs}
        display={display}
        canEdit={canEdit}
        savedFilters={savedFilters}
        savedDisplay={{
          layout: 'list',
          groupBy: resolved.group,
          orderBy: resolved.sort,
        }}
      />
      {error ? (
        <div className="mb-4">
          <Callout
            tone="negative"
            role="alert"
            label="Some Initiative data could not be loaded"
          >
            {error.message}
          </Callout>
        </div>
      ) : null}
      <div>
        <InitiativeList
          groups={groups}
          rollups={rollups}
          latestUpdate={latestUpdate}
          owners={members.labels}
          teams={teams}
          now={now}
          emptyAction={
            canEdit ? (
              <Link
                href={'/initiatives/new'}
                className={buttonVariants({ size: 'sm' })}
              >
                New Initiative
              </Link>
            ) : undefined
          }
        />
        {cursor || listResult.data?.has_more ? (
          <DataTablePagination
            ariaLabel="Initiatives pagination"
            countLabel={`${items.length} ${items.length === 1 ? 'initiative' : 'initiatives'} on this page`}
            previousHref={cursor ? href() : null}
            nextHref={listResult.data?.has_more && last ? href(last.id) : null}
            previousLabel="First page"
            nextLabel="Next initiatives"
          />
        ) : null}
      </div>
    </div>
  )
}
