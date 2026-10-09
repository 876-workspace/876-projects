import Link from 'next/link'
import { Suspense } from 'react'
import { plansQuerySchema } from '@876/projects/contracts'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { PlansData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata = { title: 'Plans' }
export default async function PlansPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ status?: string; starting_after?: string; phaseId?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const search = await searchParams
  const status = plansQuerySchema.shape.status.safeParse(search.status)
  const query = {
    ...(status.success && status.data ? { status: status.data } : {}),
    ...(search.starting_after ? { starting_after: search.starting_after } : {}),
    ...(search.phaseId ? { phaseId: search.phaseId } : {}),
  }
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href="/projects" label="Projects" className="mb-4" />
      <ProjectTabs projectId={projectId} />
      <div className="mb-5 flex items-center justify-between">
        <h1 className="876-page-title">Plans</h1>
        {canAccess(access, 'projects.edit') ? (
          <Link className="text-sm underline" href={`${base}/new`}>
            New plan
          </Link>
        ) : null}
      </div>
      <nav
        aria-label="Plan status filters"
        className="mb-5 flex flex-wrap gap-4 text-sm"
      >
        {['active', 'draft', 'completed', 'superseded', 'all'].map((value) => (
          <Link
            key={value}
            href={`${base}?${new URLSearchParams({ ...(query.phaseId ? { phaseId: query.phaseId } : {}), ...(value === 'all' ? {} : { status: value }) })}`}
            aria-current={
              (query.status ?? 'all') === value ? 'page' : undefined
            }
            className="capitalize aria-[current=page]:font-semibold aria-[current=page]:underline"
          >
            {value === 'draft' ? 'Drafts' : value}
          </Link>
        ))}
      </nav>
      <Suspense
        fallback={
          <div
            className="bg-muted h-40 animate-pulse"
            aria-label="Loading plans"
          />
        }
      >
        <PlansData orgId={orgId} projectId={projectId} query={query} />
      </Suspense>
    </div>
  )
}
