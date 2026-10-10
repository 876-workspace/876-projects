import Link from 'next/link'
import { Suspense } from 'react'
import { AppError } from '@876/ui/app-error'
import { Badge } from '@876/ui/badge'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata = { title: 'Software' }

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ q?: string; kind?: string; starting_after?: string }>
}

export default async function SoftwarePage({ params, searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href="/projects" label="Projects" className="mb-4" />
      <ProjectTabs projectId={projectId} />
      <header className="mb-6">
        <h1 className="876-page-title">Software</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
          Explore the durable features, services, workflows and models behind
          this project. Pages grow as work touches each area.
        </p>
      </header>
      <Suspense
        fallback={
          <div
            className="bg-muted mb-6 h-28 animate-pulse rounded-md"
            aria-label="Loading software overview"
          />
        }
      >
        <SoftwareOverview orgId={orgId} projectId={projectId} />
      </Suspense>
      <form
        action={`/projects/${encodeURIComponent(projectId)}/software`}
        className="mb-5 flex max-w-xl gap-2"
        role="search"
      >
        <label className="sr-only" htmlFor="software-search">
          Search software
        </label>
        <input
          id="software-search"
          name="q"
          type="search"
          placeholder="Search features and systems"
          className="bg-background flex-1 rounded-md border px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-md border px-3 py-2 text-sm">
          Search
        </button>
      </form>
      <Suspense
        fallback={
          <div
            className="bg-muted h-64 animate-pulse rounded-md"
            aria-label="Loading software map"
          />
        }
      >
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
      <AppError
        title="Software overview could not be loaded"
        error={result.error}
        variant="banner"
        showCode
      />
    )
  const overview = result.data
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <div className="mb-7 grid gap-6 border-y py-5 md:grid-cols-[2fr_1fr]">
      <section aria-labelledby="software-about">
        <h2 id="software-about" className="mb-2 font-semibold">
          {overview.project.name}
        </h2>
        <p className="text-muted-foreground text-sm">
          {overview.project.description ||
            'An application overview has not been written yet.'}
        </p>
        <p className="mt-3 text-sm">
          {overview.totalEntities} documented concepts
        </p>
        {overview.areas.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {overview.areas.map((area) => (
              <Link
                key={area.id}
                href={`${base}/${encodeURIComponent(area.key)}`}
                className="rounded-md border px-2 py-1 text-sm hover:underline"
              >
                {area.name}
              </Link>
            ))}
          </div>
        ) : null}
      </section>
      <section aria-labelledby="software-attention">
        <h2 id="software-attention" className="mb-2 font-semibold">
          Needs attention
        </h2>
        <ul className="space-y-1 text-sm">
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
            <h3 className="mt-4 text-sm font-medium">Recently changed</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {overview.recent.slice(0, 3).map((entity) => (
                <li key={entity.id}>
                  <Link
                    href={`${base}/${encodeURIComponent(entity.key)}`}
                    className="underline"
                  >
                    {entity.name}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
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
      <AppError
        title="Software map could not be loaded"
        error={result.error}
        variant="banner"
        showCode
      />
    )
  const entities = result.data.data
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <section aria-label="Software map">
      <p className="text-muted-foreground mb-3 text-sm">
        {entities.length} {entities.length === 1 ? 'concept' : 'concepts'} on
        this page
      </p>
      {entities.length === 0 ? (
        <p className="text-muted-foreground py-12 text-sm">
          No software concepts found. Agents add them gradually as work touches
          each area.
        </p>
      ) : null}
      <ul className="divide-y border-y">
        {entities.map((entity) => (
          <li
            key={entity.id}
            className="flex flex-wrap items-start justify-between gap-2 py-4"
          >
            <div>
              <Link
                href={`${base}/${encodeURIComponent(entity.key)}`}
                className="font-medium hover:underline"
              >
                {entity.name}
              </Link>
              <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
                {entity.summary ?? 'An explanation has not been added yet.'}
              </p>
            </div>
            <div className="flex gap-2">
              <Badge variant="outline">{entity.kind}</Badge>
              {entity.reviewState === 'proposed' ? (
                <Badge variant="outline">Proposed</Badge>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {result.data.has_more && entities.length ? (
        <Link
          className="mt-4 inline-block text-sm underline"
          href={`${base}?${new URLSearchParams({ ...(query.q ? { q: query.q } : {}), ...(query.kind ? { kind: query.kind } : {}), starting_after: entities.at(-1)!.id })}`}
        >
          Next page
        </Link>
      ) : null}
    </section>
  )
}
