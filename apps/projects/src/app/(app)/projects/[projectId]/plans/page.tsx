import Link from 'next/link'
import { Suspense } from 'react'
import { plansQuerySchema } from '@876/projects/contracts'
import {
  PlansData,
  planKindLabel,
  plansListHref,
} from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

const STATUS_FILTERS = [
  'active',
  'draft',
  'completed',
  'superseded',
  'all',
] as const
const KIND_FILTERS = [
  'exploration',
  'project',
  'phase-plan',
  'implementation',
  'all',
] as const

const FILTER_LINK =
  'focus-visible:outline-info rounded-sm text-[12.5px] capitalize focus-visible:outline-2 focus-visible:outline-offset-2 aria-[current=page]:font-semibold aria-[current=page]:underline'

export const metadata = { title: 'Plans' }
export default async function PlansPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{
    status?: string
    kind?: string
    starting_after?: string
    phaseId?: string
    limit?: string
  }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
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
    ...(search.phaseId ? { phaseId: search.phaseId } : {}),
    ...(search.limit && limit.success ? { limit: limit.data } : {}),
  }
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  // Filter changes reset the cursor; pagination (inside PlansData) keeps every
  // supported filter and changes only `starting_after`.
  const statusHref = (value: (typeof STATUS_FILTERS)[number]) =>
    plansListHref(base, {
      ...(query.phaseId ? { phaseId: query.phaseId } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.limit ? { limit: query.limit } : {}),
      ...(value === 'all' ? {} : { status: value }),
    })
  const kindHref = (value: (typeof KIND_FILTERS)[number]) =>
    plansListHref(base, {
      ...(query.phaseId ? { phaseId: query.phaseId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.limit ? { limit: query.limit } : {}),
      ...(value === 'all' ? {} : { kind: value }),
    })
  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title="Plans"
        actions={
          canAccess(access, 'projects.edit') ? (
            <Link
              className="focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              href={`${base}/new`}
            >
              New plan
            </Link>
          ) : undefined
        }
      />
      <nav aria-label="Plan status filters" className="flex flex-wrap gap-4">
        {STATUS_FILTERS.map((value) => (
          <Link
            key={value}
            href={statusHref(value)}
            aria-current={
              (query.status ?? 'all') === value ? 'page' : undefined
            }
            className={FILTER_LINK}
          >
            {value === 'draft' ? 'Drafts' : value}
          </Link>
        ))}
      </nav>
      <nav aria-label="Plan kind filters" className="flex flex-wrap gap-4">
        {KIND_FILTERS.map((value) => (
          <Link
            key={value}
            href={kindHref(value)}
            aria-current={(query.kind ?? 'all') === value ? 'page' : undefined}
            className={`${FILTER_LINK} normal-case`}
          >
            {value === 'all' ? 'All kinds' : planKindLabel(value)}
          </Link>
        ))}
      </nav>
      <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
        <PlansData orgId={orgId} projectId={projectId} query={query} />
      </Suspense>
    </div>
  )
}
