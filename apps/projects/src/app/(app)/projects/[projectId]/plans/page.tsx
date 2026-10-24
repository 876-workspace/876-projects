import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'
import { plansQuerySchema } from '@876/projects/contracts'
import { PlanFilterBar } from '@/features/collaboration/components/plan-filter-bar'
import {
  PlansData,
  plansListHref,
} from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb'
import { ProjectTabs } from '../_components/project-tabs'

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
  searchParams: Promise<{
    status?: string
    kind?: string
    starting_after?: string
    milestoneId?: string
    limit?: string
  }>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const search = await searchParams
  const status = plansQuerySchema.shape.status.safeParse(search.status)
  const kind = plansQuerySchema.shape.kind.safeParse(search.kind)
  const limit = plansQuerySchema.shape.limit.safeParse(search.limit)
  const query = {
    ...(status.success && status.data ? { status: status.data } : {}),
    ...(kind.success && kind.data ? { kind: kind.data } : {}),
    ...(search.starting_after ? { starting_after: search.starting_after } : {}),
    ...(search.milestoneId ? { milestoneId: search.milestoneId } : {}),
    ...(search.limit && limit.success ? { limit: limit.data } : {}),
  }
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title="Plans"
        actions={
          canAccess(access, 'projects.edit') ? (
            <ProjectsButton href={`${base}/new`}>New plan</ProjectsButton>
          ) : undefined
        }
      />
      <ProjectsTableCard
        ariaLabel="Project plans"
        description="Plans and their current revisions."
        toolbar={
          <PlanFilterBar
            base={base}
            status={search.status ?? 'all'}
            kind={search.kind ?? 'all'}
            milestoneId={search.milestoneId}
            limit={search.limit}
            clearHref={plansListHref(base, {
              ...(query.milestoneId ? { milestoneId: query.milestoneId } : {}),
              ...(query.limit ? { limit: query.limit } : {}),
            })}
          />
        }
      >
        <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
          <PlansData orgId={orgId} projectId={projectId} query={query} />
        </Suspense>
      </ProjectsTableCard>
    </div>
  )
}
