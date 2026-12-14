import type { Metadata } from 'next'
import Link from 'next/link'
import { toSearchParams } from '@/components/patterns/filter-href'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { notFound } from 'next/navigation'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { PlanFilterBar } from '@/features/collaboration/components/plan-filter-bar'
import { planViewResource, planViewSections, readProjectPlanViews, resolvePlanViewQuery } from '@/features/collaboration/plan-saved-views'
import { PLAN_STATUS_VIEWS } from '@/features/collaboration/plan-status-views'
import { resolveListView } from '@/lib/personalization/list-view'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import {
  ProjectPlanTabView,
  type LineageItem,
} from '@/features/projects/plans/project-plan-tab-view'
import {
  plansQuerySchema,
  planStatusSchema,
  type PlansQuery,
  type Plan,
} from '@876/projects/contracts'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Plans')
}

export default async function PlansPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params

  const rawQuery = await searchParams
  const query = toSearchParams(rawQuery)
  for (const key of ['kind', 'goalId', 'q']) if (rawQuery[key] === '') query.set(key, '')
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  const projectResult = await projects.projects.retrieve(orgId, projectId)
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data) {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="Project could not be loaded"
        >
          {projectResult.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  }

  const canonicalProjectId = projectResult.data.id
  const resource = planViewResource(canonicalProjectId)
  const [selected, savedResult, goalsResult] = await Promise.all([
    resolveListView(resource, query.get('status') ?? undefined, PLAN_STATUS_VIEWS, 'active'),
    projects.savedViews.list(orgId, {
      subjectType: 'plan', scopeType: 'project', scopeId: canonicalProjectId, actorUserId: userId,
    }),
    projects.goals.list(orgId, canonicalProjectId, { limit: 100 }),
  ])
  const views = readProjectPlanViews(savedResult.data?.data ?? [], canonicalProjectId)
  const resolved = resolvePlanViewQuery({ query, preferences: selected.preference, views })
  if (resolved.kind === 'missing') {
    return (
      <Page>
        <ProjectBreadcrumb projectId={projectId} />
        <ProjectTabs projectId={projectId} />
        <Callout tone="negative" role="alert" label="Plans view unavailable">
          This view or filter could not be resolved. <Link href={base + '?status=active'}>Return to active plans</Link>.
        </Callout>
      </Page>
    )
  }
  const { filters, view } = resolved
  const listQuery: Partial<PlansQuery> = {
    status: planStatusSchema.safeParse(filters.status).data,
    kind: filters.kind,
    goalId: filters.goalId,
    q: filters.q,
    limit: plansQuerySchema.shape.limit.safeParse(query.get('limit') ?? 100).data ?? 100,
    starting_after: plansQuerySchema.shape.starting_after.safeParse(query.get('starting_after')).data,
  }
  const plansListResult = await projects.plans.list(orgId, canonicalProjectId, listQuery)
  const summaries = plansListResult.data?.data ?? []
  const pageLink = (cursor?: string) => {
    const params = new URLSearchParams(query)
    if (cursor) params.set('starting_after', cursor)
    else params.delete('starting_after')
    return params.size ? `${base}?${params}` : base
  }
  const lastPlan = summaries.at(-1)
  const detailedPlans: Plan[] = (
    await Promise.all(
      summaries.map(async (summary) => {
        const res = await projects.plans.retrieve(orgId, projectId, summary.id)
        return res.data ?? null
      })
    )
  ).filter((p): p is Plan => p !== null)

  // Primary plan identified from PlanAssociation
  const primary = detailedPlans.find((p) =>
    p.associations.some(
      (a) =>
        a.targetType === 'project' &&
        a.targetId === projectId &&
        a.relation === 'primary_plan'
    )
  )

  let primaryWithLineage: { plan: Plan; lineage: LineageItem[] } | null = null
  if (primary) {
    const lineageRes = await projects.plans.lineage(
      orgId,
      projectId,
      primary.id
    )
    const lineageData = (lineageRes.data?.data ?? []).map((l) => ({
      id: l.id,
      successorId: l.successorId,
      predecessorIds: l.predecessorIds,
      reason: l.reason,
      createdAt: l.createdAt,
    }))
    primaryWithLineage = { plan: primary, lineage: lineageData }
  }

  const issuePlans = detailedPlans.filter(
    (p) =>
      p.id !== primary?.id &&
      p.associations.some((a) => a.targetType === 'issue')
  )

  const supportingPlans = detailedPlans.filter(
    (p) => p.id !== primary?.id && !issuePlans.some((ip) => ip.id === p.id)
  )

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="mt-4">
        <PlanFilterBar
          base={base}
          status={filters.status ?? 'active'}
          resource={resource}
          projectId={savedResult.error ? undefined : canonicalProjectId}
          selectedView={view}
          sections={planViewSections(base, query, views)}
          snapshot={filters}
          goals={(goalsResult.data?.data ?? []).map((goal) => ({ id: goal.id, name: goal.name }))}
          kind={listQuery.kind}
          query={listQuery.q}
          preference={selected.preference}
        />
        {savedResult.error ? <Callout tone="negative" role="alert" label="Saved views could not be loaded">{savedResult.error.message}</Callout> : null}
        {plansListResult.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Plans could not be loaded"
          >
            {plansListResult.error.message}
          </Callout>
        ) : null}
        <ProjectPlanTabView
          projectId={projectId}
          primaryPlan={primaryWithLineage}
          supportingPlans={supportingPlans}
          issuePlans={issuePlans}
          allCandidates={summaries.filter(
            (summary) => summary.status === 'active'
          )}
          filtered={
            filters.status !== 'active' ||
            Boolean(
              listQuery.kind ||
              listQuery.q ||
              listQuery.goalId ||
              listQuery.starting_after
            )
          }
          canEdit={canAccess(access, 'projects.edit')}
        />
        <DataTablePagination
          ariaLabel="Plans pagination"
          countLabel={`${summaries.length} ${summaries.length === 1 ? 'plan' : 'plans'} on this page`}
          previousHref={listQuery.starting_after ? pageLink() : null}
          nextHref={
            plansListResult.data?.has_more && lastPlan
              ? pageLink(lastPlan.id)
              : null
          }
          previousLabel="First page"
          nextLabel="Next plans"
        />
      </div>
    </Page>
  )
}
