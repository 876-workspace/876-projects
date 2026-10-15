import Link from 'next/link'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata = { title: 'Software' }

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ q?: string; kind?: string; starting_after?: string }>
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export default async function SoftwarePage({ params, searchParams }: Props) {
  await requireAppAccess({ module: 'documentation', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title="Software"
        description="Durable features, services, workflows and models behind this project. Pages grow as work touches each area."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-28" />}>
        <SoftwareOverview orgId={orgId} projectId={projectId} />
      </Suspense>
      <form
        action={`/projects/${encodeURIComponent(projectId)}/software`}
        className="flex max-w-xl gap-2"
        role="search"
      >
        <label className="sr-only" htmlFor="software-search">
          Search software
        </label>
        <ProjectsInput
          id="software-search"
          name="q"
          type="search"
          placeholder="Search features and systems"
          className="flex-1"
        />
        <ProjectsButton type="submit" variant="secondary">
          Search
        </ProjectsButton>
      </form>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <SoftwareList
          orgId={orgId}
          projectId={projectId}
          searchParams={searchParams}
        />
      </Suspense>
    </div>
  )
}

async function SoftwareOverview({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const result = await projects.software.overview(orgId, projectId)
  if (result.error)
    return (
      <ProjectsNotice
        title="Software overview could not be loaded"
        description={result.error.message}
      />
    )
  const overview = result.data
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <section aria-labelledby="software-about">
        <ProjectsCard>
          <ProjectsSectionHeading
            id="software-about"
            title={overview.project.name}
          />
          <p className="text-fg-muted text-[12.5px]">
            {overview.project.description ||
              'An application overview has not been written yet.'}
          </p>
          <p className="text-fg mt-3 text-[12.5px]">
            {overview.totalEntities} documented concepts
          </p>
          {overview.areas.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {overview.areas.map((area) => (
                <Link
                  key={area.id}
                  href={`${base}/${encodeURIComponent(area.key)}`}
                  className="border-line focus-visible:outline-info rounded-md border px-2 py-1 text-[12.5px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {area.name}
                </Link>
              ))}
            </div>
          ) : null}
        </ProjectsCard>
      </section>
      <section aria-labelledby="software-attention">
        <ProjectsCard>
          <ProjectsSectionHeading
            id="software-attention"
            title="Needs attention"
          />
          <ul className="text-fg flex flex-col gap-1 text-[12.5px]">
            <li>
              {overview.needsAttention.staleBindings} source references may be
              stale
            </li>
            <li>
              {overview.needsAttention.proposedEntities} proposed concepts need
              naming review
            </li>
            <li>
              {overview.needsAttention.pendingRuns} Runs have pending
              documentation
            </li>
          </ul>
          {overview.recent.length ? (
            <>
              <h3 className="text-fg mt-4 text-[12.5px] font-medium">
                Recently changed
              </h3>
              <ul className="mt-1 flex flex-col gap-1 text-[12.5px]">
                {overview.recent.slice(0, 3).map((entity) => (
                  <li key={entity.id}>
                    <Link
                      href={`${base}/${encodeURIComponent(entity.key)}`}
                      className={linkClass}
                    >
                      {entity.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </ProjectsCard>
      </section>
    </div>
  )
}

async function SoftwareList({
  orgId,
  projectId,
  searchParams,
}: {
  orgId: string
  projectId: string
  searchParams: Props['searchParams']
}) {
  const query = await searchParams
  const result = await projects.software.list(orgId, projectId, {
    q: query.q,
    kind: query.kind,
    startingAfter: query.starting_after,
    limit: 50,
  })
  if (result.error)
    return (
      <ProjectsNotice
        title="Software map could not be loaded"
        description={result.error.message}
      />
    )
  const entities = result.data.data
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <section aria-label="Software map">
      <ProjectsCard>
        <ProjectsSectionHeading
          title="Software map"
          detail={`${entities.length} ${entities.length === 1 ? 'concept' : 'concepts'} on this page`}
        />
        {entities.length === 0 ? (
          <p className="text-fg-muted py-12 text-[12.5px]">
            No software concepts found. Agents add them gradually as work
            touches each area.
          </p>
        ) : null}
        <ul className="divide-line divide-y">
          {entities.map((entity) => (
            <li
              key={entity.id}
              className="flex flex-wrap items-start justify-between gap-2 py-4"
            >
              <div>
                <Link
                  href={`${base}/${encodeURIComponent(entity.key)}`}
                  className={`${linkClass} text-fg font-medium no-underline hover:underline`}
                >
                  {entity.name}
                </Link>
                <p className="text-fg-muted mt-1 max-w-2xl text-[12.5px]">
                  {entity.summary ?? 'An explanation has not been added yet.'}
                </p>
              </div>
              <div className="flex gap-2">
                <StatusDot tone="neutral">{entity.kind}</StatusDot>
                {entity.reviewState === 'proposed' ? (
                  <StatusDot tone="warning">Proposed</StatusDot>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {result.data.has_more && entities.length ? (
          <Link
            className={`${linkClass} mt-4 inline-block text-[12.5px]`}
            href={`${base}?${new URLSearchParams({ ...(query.q ? { q: query.q } : {}), ...(query.kind ? { kind: query.kind } : {}), starting_after: entities.at(-1)!.id })}`}
          >
            Next page
          </Link>
        ) : null}
      </ProjectsCard>
    </section>
  )
}
