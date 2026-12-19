import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  UrlSearchControl,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { DocsModeToggle } from '@/features/docs/components/docs-mode-toggle'
import { DocsBulkData } from '@/features/docs/components/docs-bulk-data'
import { DocsCategorySettings } from '@/features/docs/components/docs-category-settings'
import { DocsSources } from '@/features/docs/components/docs-sources'
import { ProjectDocsReadinessData } from '@/features/projects/docs/project-docs-readiness-data'
import { EntityCoverageData } from './_components/entity-coverage-data'
import { Badge } from '@/design-system/primitives/badge'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Maintain docs')
}

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{
    q?: string
    kind?: string
    review_state?: string
    starting_after?: string
    includeArchived?: string
    [key: string]: string | string[] | undefined
  }>
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export default async function DocsMaintainPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'projects',
  })
  const { projectId } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  if (!canAccess(access, 'docs.maintain')) {
    redirect(base)
  }
  const { orgId, userId } = await requireProjectsContext()
  const query = await searchParams
  const canMaintain =
    canAccess(access, 'docs.maintain') &&
    canAccessModule(access, 'documentation')
  const includeArchived = query.includeArchived === 'true'
  const maintainBase = `${base}/maintain`
  const maintainFields: UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'review_state',
      label: 'Review state',
      defaultValue: '',
      options: [
        { value: '', label: 'All concepts' },
        { value: 'proposed', label: 'Proposed' },
        { value: 'accepted', label: 'Accepted' },
      ],
    },
  ]
  const { chips, clearHref } = buildActiveFilterChips(
    maintainBase,
    query,
    maintainFields
  )

  return (
    <Page>
      <ProjectBreadcrumb
        projectId={projectId}
        section={{ label: 'Docs', href: base }}
      />
      <ProjectTabs projectId={projectId} />
      <div className="mt-4 flex flex-col gap-5">
        <DocsModeToggle
          base={base}
          userId={userId}
          canMaintain={canMaintain}
          mode="maintain"
        />
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>Maintain</PageTitle>
            <p className="sr-only">Docs health at maintainer density: coverage, proposed names, stale bindings, and the software map behind the reader.</p>
          </PageHeader.Title>
          <PageHeader.Controls>
            {
            <UrlSearchControl
              basePath={maintainBase}
              initialValue={query.q ?? ''}
              placeholder="Search software"
            />
          }
            {
            <UrlFilterMenu
              basePath={maintainBase}
              fields={maintainFields}
              values={{ review_state: query.review_state ?? '' }}
            />
          }
            {
            chips.length > 0 ? (
              <ActiveFilterChips chips={chips} clearHref={clearHref} />
            ) : undefined
          }
          </PageHeader.Controls>
        </PageHeader.Root>
        <Suspense fallback={<Skeleton className="h-48" />}>
          <DocsBulkData
            orgId={orgId}
            projectId={projectId}
            userId={userId}
            base={base}
            canMaintain={canMaintain}
            initialShowArchived={includeArchived}
          />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-28" />}>
          <SoftwareOverview orgId={orgId} projectId={projectId} />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-32" />}>
          <DocsSources orgId={orgId} projectId={projectId} />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-32" />}>
          <DocsCategories orgId={orgId} projectId={projectId} />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <DocsCoverage orgId={orgId} projectId={projectId} />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-64" />}>
          <SoftwareList orgId={orgId} projectId={projectId} query={query} />
        </Suspense>
      </div>
    </Page>
  )
}

async function DocsCategories({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const result = await projects.docs.projectConfig(orgId, projectId)
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Documentation categories could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  return <DocsCategorySettings projectId={projectId} initial={result.data} />
}

async function DocsCoverage({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const result = await projects.docs.coverage(orgId, projectId)
  if (result.error)
    return (
      <section aria-labelledby="maintain-coverage">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2} id="maintain-coverage">
              Coverage
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <ProjectDocsReadinessData orgId={orgId} projectId={projectId} />
            </Suspense>
            <Callout
              tone="negative"
              role="alert"
              label="Docs coverage could not be loaded"
            >
              {result.error.message}
            </Callout>
          </CardContent>
        </Card>
      </section>
    )
  const coverage = result.data
  const base = `/projects/${encodeURIComponent(projectId)}/docs/maintain/entities`
  const counts: Array<[string, number]> = [
    ['Needs review', coverage.counts['needs-review']],
    ['Possibly stale', coverage.counts['possibly-stale']],
    ['Stub', coverage.counts.stub],
    ['Outline', coverage.counts.outline],
    ['Documented', coverage.counts.documented],
    ['Unbound pages', coverage.unboundPages],
  ]
  return (
    <section aria-labelledby="maintain-coverage">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2} id="maintain-coverage">
            Coverage
          </CardTitle>
          <CardDescription>
            {coverage.counts.total
              ? `${coverage.counts.total} concepts tracked`
              : undefined}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {coverage.counts.total === 0 ? (
            <p className="text-fg-muted text-small">Not documented yet</p>
          ) : (
            <>
              <Suspense fallback={<Skeleton className="h-28" />}>
                <EntityCoverageData
                  orgId={orgId}
                  projectId={projectId}
                  coverage={coverage}
                />
              </Suspense>
              <Suspense fallback={<Skeleton className="h-48" />}>
                <ProjectDocsReadinessData orgId={orgId} projectId={projectId} />
              </Suspense>
              <ul className="text-fg text-small mt-4 flex flex-wrap gap-x-5 gap-y-1">
                {counts.map(([label, count]) => (
                  <li key={label}>
                    {label}: <strong>{count}</strong>
                  </li>
                ))}
              </ul>
              {coverage.backfillQueue.length ? (
                <>
                  <h3 className="text-fg text-small mt-4 font-medium">
                    Backfill queue
                  </h3>
                  <ul className="text-small mt-1 flex flex-col gap-1">
                    {coverage.backfillQueue.slice(0, 8).map((entry) => (
                      <li
                        key={entry.entityId}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <Link
                          href={`${base}/${encodeURIComponent(entry.entityKey)}`}
                          className={linkClass}
                        >
                          {entry.entityName}
                        </Link>
                        <Badge tone="neutral">{entry.state}</Badge>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {coverage.conceptualAdvisories.length ? (
                <>
                  <h3 className="text-fg text-small mt-4 font-medium">
                    Conceptual pages to review
                  </h3>
                  <p className="text-fg-muted text-small mt-1">
                    Covered software changed. These advisories do not block
                    completion.
                  </p>
                  <ul className="text-small mt-1">
                    {coverage.conceptualAdvisories.map((page) => (
                      <li key={page.id}>
                        <Link
                          className={linkClass}
                          href={`/projects/${encodeURIComponent(projectId)}/docs/pages/${page.key.split('/').map(encodeURIComponent).join('/')}`}
                        >
                          {page.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </section>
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
      <Callout
        tone="negative"
        role="alert"
        label="Software overview could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  const overview = result.data
  const base = `/projects/${encodeURIComponent(projectId)}/docs/maintain/entities`
  const maintainBase = `/projects/${encodeURIComponent(projectId)}/docs/maintain`
  return (
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <section aria-labelledby="software-about">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2} id="software-about">
              {overview.project.name}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-fg-muted text-small">
              {overview.project.description ||
                'An application overview has not been written yet.'}
            </p>
            <p className="text-fg text-small mt-3">
              {overview.totalEntities} documented concepts
            </p>
            {overview.areas.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {overview.areas.map((area) => (
                  <Link
                    key={area.id}
                    href={`${base}/${encodeURIComponent(area.key)}`}
                    className="border-line focus-visible:outline-info text-small rounded-md border px-2 py-1 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {area.name}
                  </Link>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </section>
      <section aria-labelledby="software-attention">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2} id="software-attention">
              Needs attention
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="text-fg text-small flex flex-col gap-1">
              <li>
                {overview.needsAttention.staleBindings} source references may be
                stale
              </li>
              <li>
                {overview.needsAttention.orphanedBindings} bindings resolve to
                zero files or symbols
              </li>
              <li>
                {overview.needsAttention.proposedEntities} proposed concepts
                need naming or source mapping review
              </li>
              <li>
                {overview.needsAttention.pendingRuns} Runs need Docs attention
              </li>
            </ul>
            {overview.needsAttention.proposedEntities > 0 ? (
              <Link
                href={`${maintainBase}?review_state=proposed`}
                className={`${linkClass} text-small mt-3 inline-block`}
              >
                Review proposed names and unmapped sources
              </Link>
            ) : null}
            {overview.recent.length ? (
              <>
                <h3 className="text-fg text-small mt-4 font-medium">
                  Recently changed
                </h3>
                <ul className="text-small mt-1 flex flex-col gap-1">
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
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

async function SoftwareList({
  orgId,
  projectId,
  query,
}: {
  orgId: string
  projectId: string
  query: Awaited<Props['searchParams']>
}) {
  const result = await projects.software.list(orgId, projectId, {
    q: query.q,
    kind: query.kind,
    reviewState:
      query.review_state === 'proposed' || query.review_state === 'accepted'
        ? query.review_state
        : undefined,
    startingAfter: query.starting_after,
    limit: 50,
  })
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Software map could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  const entities = result.data.data
  const entityBase = `/projects/${encodeURIComponent(projectId)}/docs/maintain/entities`
  const base = `/projects/${encodeURIComponent(projectId)}/docs/maintain`
  return (
    <section aria-label="Software map">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Software map
          </CardTitle>
          <CardDescription>{`${entities.length} ${entities.length === 1 ? 'concept' : 'concepts'} on this page`}</CardDescription>
        </CardHeader>
        <CardContent>
          {entities.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No software concepts found</EmptyTitle>
                <EmptyDescription>
                  Agents add them gradually as work touches each area.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
          <ul className="divide-divider divide-y">
            {entities.map((entity) => (
              <li
                key={entity.id}
                className="flex flex-wrap items-start justify-between gap-2 py-4"
              >
                <div>
                  <Link
                    href={`${entityBase}/${encodeURIComponent(entity.key)}`}
                    className={`${linkClass} text-fg font-medium no-underline hover:underline`}
                  >
                    {entity.name}
                  </Link>
                  <p className="text-fg-muted text-small mt-1 max-w-2xl">
                    {entity.summary ?? 'An explanation has not been added yet.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-fg-muted text-caption">
                    {entity.kind}
                  </span>
                  {entity.reviewState === 'proposed' ? (
                    <Badge tone="warning">Proposed</Badge>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {result.data.has_more && entities.length ? (
            <Link
              className={`${linkClass} text-small mt-4 inline-block`}
              href={`${base}?${new URLSearchParams({ ...(query.q ? { q: query.q } : {}), ...(query.kind ? { kind: query.kind } : {}), starting_after: entities.at(-1)!.id })}`}
            >
              Next page
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </section>
  )
}
