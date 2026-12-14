import Link from 'next/link'
import type { ViewPreference } from '@/lib/personalization/views'
import type {
  ProjectViewFilter,
  SavedViewDisplay,
} from '@876/projects/contracts'
import { projectViewFilterSchema, SAVED_VIEW_FILTER_VERSION } from '@876/projects/contracts'
import type { ProjectFilterStatus } from '@/features/projects/status-options'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import {
  DEFAULT_PORTFOLIO_COLUMNS,
  ProjectsPortfolioView,
  type PortfolioColumnKey,
  type PortfolioGroupBy,
  type PortfolioLayout,
} from '@/features/projects/portfolio/projects-portfolio-view'
import { Callout } from '@/design-system/data/callout'

export type PortfolioQueryParams = {
  view?: string
  status?: string
  health?: string
  lead?: string
  team?: string
  member?: string
  customer?: string
  overdue?: string
  maxUpdateAgeDays?: string
  blocked?: string
  activeRun?: string
  failedRun?: string
  verificationPending?: string
  docsPending?: string
  q?: string
  layout?: string
  groupBy?: string
  cursor?: string
}

function splitCsv(val?: string): string[] | undefined {
  if (!val) return undefined
  const parts = val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return parts.length > 0 ? parts : undefined
}

export async function ProjectsData({
  status = 'active',
  queryParams = {},
  preference,
}: {
  status?: ProjectFilterStatus
  queryParams?: PortfolioQueryParams
  preference?: ViewPreference
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const canEdit = canAccess(access, 'projects.edit')

  const [savedViewsRes, members] = await Promise.all([
    projects.savedViews.list(orgId, {
      subjectType: 'project',
      scopeType: 'tenant',
    }),
    loadMemberLabels(orgId),
  ])

  const savedViews = savedViewsRes.data?.data ?? []
  const defaultRef = preference?.defaultViewRef
  const preferredId =
    queryParams.status === undefined && defaultRef?.startsWith('saved:')
      ? defaultRef.slice('saved:'.length)
      : undefined
  const selectedId = queryParams.view ?? preferredId
  const selectedSavedView = savedViews.find((view) => view.id === selectedId)
  const savedFilter = selectedSavedView
    ? projectViewFilterSchema.safeParse(selectedSavedView.filters)
    : null

  if (queryParams.view !== undefined && !savedFilter?.success) {
    return (
      <Callout tone="negative" role="alert" label="This saved view is unavailable">
        <Link href="/projects?status=active">Open active projects</Link>
      </Callout>
    )
  }

  let rawFilters: Partial<ProjectViewFilter> = {
    v: SAVED_VIEW_FILTER_VERSION,
  }
  let initialLayout: PortfolioLayout = 'list'
  let initialGroupBy: PortfolioGroupBy = 'none'
  let initialColumns: PortfolioColumnKey[] = DEFAULT_PORTFOLIO_COLUMNS

  if (selectedSavedView && savedFilter?.success) {
    rawFilters = savedFilter.data
    const display = selectedSavedView.display as SavedViewDisplay | undefined
    if (display?.layout === 'board' || display?.layout === 'list') {
      initialLayout = display.layout
    }
    if (
      display?.groupBy &&
      ['none', 'status', 'health', 'lead', 'team', 'targetDate'].includes(
        display.groupBy
      )
    ) {
      initialGroupBy = display.groupBy as PortfolioGroupBy
    }
    if (display?.properties && display.properties.length > 0) {
      initialColumns = display.properties as PortfolioColumnKey[]
    }
  } else {
    const healthList = splitCsv(queryParams.health)
    if (healthList) rawFilters.health = healthList
    const leadList = splitCsv(queryParams.lead)
    if (leadList) rawFilters.leadUserId = leadList
    const teamList = splitCsv(queryParams.team)
    if (teamList) rawFilters.teamId = teamList
    const memberList = splitCsv(queryParams.member)
    if (memberList) rawFilters.memberUserId = memberList
    const customerList = splitCsv(queryParams.customer)
    if (customerList) rawFilters.customerId = customerList
    if (queryParams.overdue === 'true') rawFilters.overdue = true
    if (queryParams.maxUpdateAgeDays) {
      const parsedAge = Number.parseInt(queryParams.maxUpdateAgeDays, 10)
      if (!Number.isNaN(parsedAge) && parsedAge >= 0) {
        rawFilters.maxUpdateAgeDays = parsedAge
      }
    }
    if (queryParams.blocked === 'true') rawFilters.blocked = true
    if (queryParams.activeRun === 'true') rawFilters.activeRun = true
    if (queryParams.failedRun === 'true') rawFilters.failedRun = true
    if (queryParams.verificationPending === 'true')
      rawFilters.verificationPending = true
    if (queryParams.docsPending === 'true') rawFilters.docsPending = true
    if (queryParams.q?.trim()) rawFilters.q = queryParams.q.trim()

    if (queryParams.layout === 'board' || queryParams.layout === 'list') {
      initialLayout = queryParams.layout
    }
    if (
      queryParams.groupBy &&
      ['none', 'status', 'health', 'lead', 'team', 'targetDate'].includes(
        queryParams.groupBy
      )
    ) {
      initialGroupBy = queryParams.groupBy as PortfolioGroupBy
    }
  }

  if (!savedFilter?.success || queryParams.status !== undefined) {
    rawFilters.status = status === 'active' ? ['planned', 'active'] : [status]
  }

  const portfolioResult = await projects.projects.portfolio(orgId, {
    filters: rawFilters,
    ...(queryParams.cursor ? { cursor: queryParams.cursor } : {}),
  })
  if (portfolioResult.error || !portfolioResult.data) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Some project data could not be loaded"
      >
        {portfolioResult.error?.message ?? 'Could not load project portfolio.'}
      </Callout>
    )
  }

  const activeViewId =
    queryParams.status === undefined
      ? (savedFilter?.success ? selectedSavedView?.id ?? status : status)
      : status

  const nextCursor = portfolioResult.data.nextCursor
  const nextParams = new URLSearchParams(
    Object.entries(queryParams).filter(
      (entry): entry is [string, string] =>
        entry[0] !== 'cursor' && typeof entry[1] === 'string' && entry[1] !== ''
    )
  )
  if (selectedSavedView && savedFilter?.success)
    nextParams.set('view', selectedSavedView.id)
  if (nextCursor) nextParams.set('cursor', nextCursor)

  return (
    <>
      <ProjectsPortfolioView
        items={portfolioResult.data.items}
        people={members.labels}
        availableTeams={portfolioResult.data.availableTeams}
        availableCustomers={portfolioResult.data.availableCustomers}
        savedViews={savedViews}
        activeViewId={activeViewId}
        preference={preference}
        appliedFilters={portfolioResult.data.appliedFilters}
        initialLayout={initialLayout}
        initialGroupBy={initialGroupBy}
        initialColumns={initialColumns}
        canEdit={canEdit}
      />
      {portfolioResult.data.truncated && nextCursor ? (
        <p className="text-fg-muted mt-3 text-sm" role="status">
          More Projects match these filters than are shown.{' '}
          <a
            href={`?${nextParams.toString()}`}
            className="text-info inline-flex min-h-11 items-center underline"
          >
            Show the next set
          </a>
        </p>
      ) : null}
    </>
  )
}
