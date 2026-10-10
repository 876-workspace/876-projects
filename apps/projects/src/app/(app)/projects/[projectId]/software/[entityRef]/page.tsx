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
import { canAccess } from '@/lib/auth/access-context'
import { SoftwareReviewActions } from '@/features/software/components/software-review-actions'
import { SourceReviewActions } from '@/features/software/components/source-review-actions'
import { ProjectTabs } from '../../_components/project-tabs'

type Props = { params: Promise<{ projectId: string; entityRef: string }> }

export default async function SoftwareEntityPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, entityRef } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href={base} label="Software" className="mb-4" />
      <ProjectTabs projectId={projectId} />
      <Suspense
        fallback={
          <div
            className="bg-muted h-64 animate-pulse rounded-md"
            aria-label="Loading software concept"
          />
        }
      >
        <SoftwareEntityData
          orgId={orgId}
          projectId={projectId}
          entityRef={entityRef}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}

async function SoftwareEntityData({
  orgId,
  projectId,
  entityRef,
  canEdit,
}: {
  orgId: string
  projectId: string
  entityRef: string
  canEdit: boolean
}) {
  const result = await projects.software.detail(orgId, projectId, entityRef)
  if (result.error)
    return (
      <AppError
        title="Software concept could not be loaded"
        error={result.error}
        variant="banner"
        showCode
      />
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
    <article className="max-w-5xl">
      <header className="mb-8 border-b pb-6">
        <div className="mb-2 flex flex-wrap gap-2">
          <Badge variant="outline">{entity.kind}</Badge>
          <Badge variant="outline">{entity.lifecycle}</Badge>
          {entity.reviewState === 'proposed' ? (
            <Badge variant="outline">Proposed</Badge>
          ) : null}
        </div>
        <h1 className="876-page-title">{entity.name}</h1>
        <p className="mt-3 max-w-3xl text-base">
          {entity.summary ?? 'An overview has not been written yet.'}
        </p>
        <p className="text-muted-foreground mt-2 text-sm">
          {entity.verificationState} · {entity.confidence} confidence ·{' '}
          {entity.docDepth} documentation
        </p>
        {canEdit ? (
          <SoftwareReviewActions
            projectId={projectId}
            entityRef={entity.key}
            name={entity.name}
            revision={entity.revision}
            proposed={entity.reviewState === 'proposed'}
          />
        ) : null}
      </header>
      <section className="mb-8" aria-labelledby="software-documentation">
        <h2 id="software-documentation" className="mb-2 font-semibold">
          Understand
        </h2>
        {entity.docPageId ? (
          <Link
            className="text-sm underline"
            href={`${base}/wiki/${encodeURIComponent(entity.docPageId)}`}
          >
            Read the explanation and revision history
          </Link>
        ) : (
          <p className="text-muted-foreground text-sm">
            A detailed explanation has not been written yet.
          </p>
        )}
      </section>
      <section className="mb-8" aria-labelledby="software-code">
        <h2 id="software-code" className="mb-2 font-semibold">
          Source and reference
        </h2>
        {bindings.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No source bindings recorded.
          </p>
        ) : (
          <ul className="divide-y border-y">
            {bindings.map((link) => (
              <li key={link.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{link.role}</Badge>
                  <span>
                    {link.label ??
                      link.binding.symbolName ??
                      link.binding.locator}
                  </span>
                  <Badge variant="outline">{link.freshness}</Badge>
                </div>
                <p className="text-muted-foreground mt-1 font-mono text-xs break-all">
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
                      className="underline"
                    >
                      Open at observed revision
                    </a>
                  ) : null}
                  {link.source?.branchUrl ? (
                    <a
                      href={link.source.branchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Open branch
                    </a>
                  ) : null}
                </div>
                {canEdit &&
                (link.binding.kind === 'path' ||
                  link.binding.kind === 'symbol') ? (
                  <SourceReviewActions
                    projectId={projectId}
                    entityRef={entity.key}
                    linkId={link.id}
                    observedRevision={link.observedRevision}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mb-8" aria-labelledby="software-relations">
        <h2 id="software-relations" className="mb-2 font-semibold">
          Relationships
        </h2>
        {relations.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No relationships recorded.
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {relations.map((relation) => (
              <li key={relation.id}>
                {relation.type}{' '}
                <Link
                  href={`${base}/software/${encodeURIComponent(relation.relatedEntity.key)}`}
                  className="underline"
                >
                  {relation.relatedEntity.name}
                </Link>
                {relation.note ? ` — ${relation.note}` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mb-8" aria-labelledby="software-delivery">
        <h2 id="software-delivery" className="mb-2 font-semibold">
          Delivery
        </h2>
        {links.length === 0 ? (
          <p className="text-muted-foreground text-sm">No work linked yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {links.map((link) => (
              <li key={link.id}>
                <Badge variant="outline">{link.relation}</Badge>{' '}
                {link.subjectType === 'issue' ? (
                  <Link
                    className="underline"
                    href={`/issues/${encodeURIComponent(link.subjectId)}`}
                  >
                    Open Issue
                  </Link>
                ) : link.subjectType === 'phase' ? (
                  <Link
                    className="underline"
                    href={`/phases/${encodeURIComponent(link.subjectId)}`}
                  >
                    Open Phase
                  </Link>
                ) : link.subjectType === 'run' ? (
                  <Link
                    className="underline"
                    href={`/delivery/runs/${encodeURIComponent(link.subjectId)}`}
                  >
                    Open Run
                  </Link>
                ) : link.subjectType === 'wiki-page' ? (
                  <Link
                    className="underline"
                    href={`${base}/wiki/${encodeURIComponent(link.subjectId)}`}
                  >
                    Open document
                  </Link>
                ) : (
                  `${link.subjectType} ${link.subjectId}`
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        className="text-muted-foreground mb-8 border-t pt-4 text-sm"
        aria-label="Freshness"
      >
        <strong className="text-foreground">Freshness: {freshness}.</strong>{' '}
        Based on changes recorded by tracked Runs. Commits outside Projects may
        not be observed.
      </section>
    </article>
  )
}
