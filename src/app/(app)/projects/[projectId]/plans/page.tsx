import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { notFound } from 'next/navigation'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import {
  ProjectPlanTabView,
  type LineageItem,
} from '@/features/projects/plans/project-plan-tab-view'
import type { Plan } from '@876/projects/contracts'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Plans')
}

export default async function PlansPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  const [projectResult, plansListResult] = await Promise.all([
    projects.projects.retrieve(orgId, projectId),
    projects.plans.list(orgId, projectId, { limit: 100, status: 'active' }),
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
        <ResourceToolbar
          title={`${projectResult.data.name} Plans`}
          description="Project plans, lineage history, and issue delivery plans."
        />
        <ProjectPlanTabView
          projectId={projectId}
          primaryPlan={primaryWithLineage}
          supportingPlans={supportingPlans}
          issuePlans={issuePlans}
          allCandidates={summaries}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </div>
    </Page>
  )
}
