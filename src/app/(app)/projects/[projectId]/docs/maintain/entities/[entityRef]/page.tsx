import Link from 'next/link'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { canAccess } from '@/lib/auth/access-context'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { SoftwareReviewActions } from '@/features/software/components/software-review-actions'
import { SourceReviewActions } from '@/features/software/components/source-review-actions'
import { ProjectBreadcrumb } from '../../../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../../../_components/project-tabs.js'
import { softwareKindLabel } from '@876/projects/software-vocabulary'
import { termLabel } from '@876/projects/vocabulary'
import { Skeleton } from '@/design-system/data/skeleton'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

type Props = { params: Promise<{ projectId: string; entityRef: string }> }

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export default async function SoftwareEntityPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'docs.maintain',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, entityRef } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/docs/maintain`
  return (
    <Page>
      <PageBack href={base} label="Docs" />
      <ProjectBreadcrumb
        projectId={projectId}
        section={{ label: 'Docs', href: base }}
      />
      <ProjectTabs projectId={projectId} />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <SoftwareEntityData
          orgId={orgId}
          projectId={projectId}
          entityRef={entityRef}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
      </Suspense>
    </Page>
  )
}

async function SoftwareEntityData({
  orgId,
  projectId,
  entityRef,
  canMaintain,
}: {
  orgId: string
  projectId: string
  entityRef: string
  canMaintain: boolean
}) {
  const result = await projects.software.detail(orgId, projectId, entityRef)
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Software concept could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  const { entity, relations, links, bindings } = result.data
  const base = `/projects/${encodeURIComponent(projectId)}`
  const freshness = bindings.some((link) => link.freshness === 'needs-review')
    ? 'Needs review'
    : bindings.some((link) => link.freshness === 'possibly-stale')
      ? 'Possibly stale'
      : bindings.some(
            (link) =>
              link.freshness === 'unverified' ||
              link.freshness === 'unavailable'
          )
        ? 'Not verified'
        : bindings.length
          ? 'Current from tracked changes'
          : 'No source bindings'
  return (
    <article className="flex max-w-5xl flex-col gap-8">
      <header className="border-line border-b pb-6">
        <div className="mb-2 flex flex-wrap gap-2">
          <Badge variant="dot" tone="neutral">
            {softwareKindLabel(entity.kind)}
          </Badge>
          <Badge variant="dot" tone="neutral">
            {entity.lifecycle}
          </Badge>
          {entity.reviewState === 'proposed' ? (
            <Badge variant="dot" tone="warning">
              Proposed
            </Badge>
          ) : null}
        </div>
        <PageTitle>{entity.name}</PageTitle>
        <p className="text-fg text-small mt-3 max-w-3xl">
          {entity.summary ?? 'An overview has not been written yet.'}
        </p>
        <p className="text-fg-muted text-small mt-2">
          {entity.verificationState} · {entity.confidence} confidence ·{' '}
          {entity.docDepth} documentation
        </p>
        {canMaintain ? (
          <SoftwareReviewActions
            projectId={projectId}
            entityRef={entity.key}
            name={entity.name}
            revision={entity.revision}
            proposed={entity.reviewState === 'proposed'}
          />
        ) : null}
      </header>
      <section aria-labelledby="software-documentation">
        <Card>
          <CardHeader>
            <CardTitle
              role="heading"
              aria-level={2}
              id="software-documentation"
            >
              Understand
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-fg-muted text-small">
              A detailed explanation has not been written yet.
            </p>
          </CardContent>
        </Card>
      </section>
      <section aria-labelledby="software-code">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2} id="software-code">
              Source and reference
            </CardTitle>
          </CardHeader>
          <CardContent>
            {bindings.length === 0 ? (
              <p className="text-fg-muted text-small">
                No source bindings recorded.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {bindings.map((link) => (
                  <li key={link.id} className="text-small py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="dot" tone="neutral">
                        {link.role}
                      </Badge>
                      <span className="text-fg">
                        {link.label ??
                          link.binding.symbolName ??
                          link.binding.locator}
                      </span>
                      <Badge variant="dot" tone="neutral">
                        {link.freshness}
                      </Badge>
                    </div>
                    <p className="text-fg-muted text-caption mt-1 font-mono break-all">
                      {link.binding.locator}
                      {link.binding.symbolName
                        ? ` · ${link.binding.symbolName}`
                        : ''}
                    </p>
                    <div className="mt-1 flex gap-3">
                      {link.source?.permalink ? (
                        <a
                          href={link.source.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={linkClass}
                        >
                          Open at observed revision
                        </a>
                      ) : null}
                      {link.source?.branchUrl ? (
                        <a
                          href={link.source.branchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={linkClass}
                        >
                          Open branch
                        </a>
                      ) : null}
                    </div>
                    {canMaintain &&
                    (link.binding.kind === 'path' ||
                      link.binding.kind === 'symbol') ? (
                      <SourceReviewActions
                        projectId={projectId}
                        entityRef={entity.key}
                        linkId={link.id}
                        observedRevision={link.observedRevision}
                        bindingKind={link.binding.kind}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
      <section aria-labelledby="software-relations">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2} id="software-relations">
              Relationships
            </CardTitle>
          </CardHeader>
          <CardContent>
            {relations.length === 0 ? (
              <p className="text-fg-muted text-small">
                No relationships recorded.
              </p>
            ) : (
              <ul className="text-fg text-small flex flex-col gap-2">
                {relations.map((relation) => (
                  <li key={relation.id}>
                    {relation.type}{' '}
                    <Link
                      href={`${base}/entities/${encodeURIComponent(relation.relatedEntity.key)}`}
                      className={linkClass}
                    >
                      {relation.relatedEntity.name}
                    </Link>
                    {relation.note ? ` — ${relation.note}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
      <section aria-labelledby="software-delivery">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2} id="software-delivery">
              Runs
            </CardTitle>
          </CardHeader>
          <CardContent>
            {links.length === 0 ? (
              <p className="text-fg-muted text-small">
                No linked delivery records yet.
              </p>
            ) : (
              <ul className="text-small flex flex-col gap-2">
                {links.map((link) => (
                  <li
                    key={link.id}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Badge variant="dot" tone="neutral">
                      {link.relation}
                    </Badge>
                    {link.subjectType === 'issue' ? (
                      <Link
                        className={linkClass}
                        href={`/issues/${encodeURIComponent(link.subjectId)}`}
                      >
                        Open {termLabel('issue')}
                      </Link>
                    ) : link.subjectType === 'goal' ? (
                      <Link
                        className={linkClass}
                        href={`/goals/${encodeURIComponent(link.subjectId)}`}
                      >
                        Open goal
                      </Link>
                    ) : link.subjectType === 'run' ? (
                      <Link
                        className={linkClass}
                        href={`/runs/${encodeURIComponent(link.subjectId)}`}
                      >
                        Open {termLabel('run')}
                      </Link>
                    ) : (
                      `${link.subjectType} ${link.subjectId}`
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
      <section aria-label="Freshness">
        <Card>
          <CardContent>
            <p className="text-fg-muted text-small">
              <strong className="text-fg">Freshness: {freshness}.</strong> Based
              on changes recorded by tracked Runs. Commits outside Projects may
              not be observed.
            </p>
          </CardContent>
        </Card>
      </section>
    </article>
  )
}
