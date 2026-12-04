import type { Metadata } from 'next'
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
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  const query = toSearchParams(await searchParams)
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  const selected = await resolveListView(
    'plans.status',
    query.get('status') ?? undefined,
    PLAN_STATUS_VIEWS,
    'active'
  )
  const listQuery: Partial<PlansQuery> = {
    status: planStatusSchema.safeParse(selected.value).data,
    kind: plansQuerySchema.shape.kind.safeParse(query.get('kind')).data,
    goalId: plansQuerySchema.shape.goalId.safeParse(query.get('goalId')).data,
    q: plansQuerySchema.shape.q.safeParse(query.get('q')).data,
    limit:
      plansQuerySchema.shape.limit.safeParse(query.get('limit') ?? 100).data ??
      100,
    starting_after: plansQuerySchema.shape.starting_after.safeParse(
      query.get('starting_after')
    ).data,
  }

  const [projectResult, plansListResult] = await Promise.all([
    projects.projects.retrieve(orgId, projectId),
    projects.plans.list(orgId, projectId, listQuery),
  ])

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
          status={selected.value}
          kind={listQuery.kind}
          query={listQuery.q}
          preference={selected.preference}
        />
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
            selected.value !== 'active' ||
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
