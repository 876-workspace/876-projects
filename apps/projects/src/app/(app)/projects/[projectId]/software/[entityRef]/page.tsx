import Link from 'next/link'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { canAccess } from '@/lib/auth/access-context'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { SoftwareReviewActions } from '@/features/software/components/software-review-actions'
import { SourceReviewActions } from '@/features/software/components/source-review-actions'
import { ProjectTabs } from '../../_components/project-tabs'
import { softwareKindLabel } from '@876/projects/software-vocabulary'
import { termLabel } from '@876/projects/vocabulary'

type Props = { params: Promise<{ projectId: string; entityRef: string }> }

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export default async function SoftwareEntityPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, entityRef } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href={base} className="hover:text-fg">
          Software
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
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
      <ProjectsNotice
        title="Software concept could not be loaded"
        description={result.error.message}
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
    <article className="flex max-w-5xl flex-col gap-8">
      <header className="border-line border-b pb-6">
        <div className="mb-2 flex flex-wrap gap-2">
          <StatusDot tone="neutral">{softwareKindLabel(entity.kind)}</StatusDot>
          <StatusDot tone="neutral">{entity.lifecycle}</StatusDot>
          {entity.reviewState === 'proposed' ? (
            <StatusDot tone="warning">Proposed</StatusDot>
          ) : null}
        </div>
        <h1 className="projects-page-title">{entity.name}</h1>
        <p className="text-fg mt-3 max-w-3xl text-[13.5px]">
          {entity.summary ?? 'An overview has not been written yet.'}
        </p>
        <p className="text-fg-muted mt-2 text-[12.5px]">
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
      <section aria-labelledby="software-documentation">
        <ProjectsCard>
          <ProjectsSectionHeading
            id="software-documentation"
            title="Understand"
          />
          {entity.docPageId ? (
            <Link
              className={`${linkClass} text-[12.5px]`}
              href={`${base}/wiki/${encodeURIComponent(entity.docPageId)}`}
            >
              Read the explanation and revision history
            </Link>
          ) : (
            <p className="text-fg-muted text-[12.5px]">
              A detailed explanation has not been written yet.
            </p>
          )}
        </ProjectsCard>
      </section>
      <section aria-labelledby="software-code">
        <ProjectsCard>
          <ProjectsSectionHeading
            id="software-code"
            title="Source and reference"
          />
          {bindings.length === 0 ? (
            <p className="text-fg-muted text-[12.5px]">
              No source bindings recorded.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {bindings.map((link) => (
                <li key={link.id} className="py-3 text-[12.5px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDot tone="neutral">{link.role}</StatusDot>
                    <span className="text-fg">
                      {link.label ??
                        link.binding.symbolName ??
                        link.binding.locator}
                    </span>
                    <StatusDot tone="neutral">{link.freshness}</StatusDot>
                  </div>
                  <p className="text-fg-muted mt-1 font-mono text-[11.5px] break-all">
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
        </ProjectsCard>
      </section>
      <section aria-labelledby="software-relations">
        <ProjectsCard>
          <ProjectsSectionHeading
            id="software-relations"
            title="Relationships"
          />
          {relations.length === 0 ? (
            <p className="text-fg-muted text-[12.5px]">
              No relationships recorded.
            </p>
          ) : (
            <ul className="text-fg flex flex-col gap-2 text-[12.5px]">
              {relations.map((relation) => (
                <li key={relation.id}>
                  {relation.type}{' '}
                  <Link
                    href={`${base}/software/${encodeURIComponent(relation.relatedEntity.key)}`}
                    className={linkClass}
                  >
                    {relation.relatedEntity.name}
                  </Link>
                  {relation.note ? ` — ${relation.note}` : ''}
                </li>
              ))}
            </ul>
          )}
        </ProjectsCard>
      </section>
      <section aria-labelledby="software-delivery">
        <ProjectsCard>
          <ProjectsSectionHeading id="software-delivery" title="Delivery" />
          {links.length === 0 ? (
            <p className="text-fg-muted text-[12.5px]">
              No linked delivery records yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2 text-[12.5px]">
              {links.map((link) => (
                <li key={link.id} className="flex flex-wrap items-center gap-2">
                  <StatusDot tone="neutral">{link.relation}</StatusDot>
                  {link.subjectType === 'issue' ? (
                    <Link
                      className={linkClass}
                      href={`/issues/${encodeURIComponent(link.subjectId)}`}
                    >
                      Open {termLabel('issue')}
                    </Link>
                  ) : link.subjectType === 'milestone' ? (
                    <Link
                      className={linkClass}
                      href={`/milestones/${encodeURIComponent(link.subjectId)}`}
                    >
                      Open {termLabel('milestone')}
                    </Link>
                  ) : link.subjectType === 'run' ? (
                    <Link
                      className={linkClass}
                      href={`/delivery/runs/${encodeURIComponent(link.subjectId)}`}
                    >
                      Open {termLabel('run')}
                    </Link>
                  ) : link.subjectType === 'wiki-page' ? (
                    <Link
                      className={linkClass}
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
        </ProjectsCard>
      </section>
      <section aria-label="Freshness">
        <ProjectsCard>
          <p className="text-fg-muted text-[12.5px]">
            <strong className="text-fg">Freshness: {freshness}.</strong> Based
            on changes recorded by tracked Runs. Commits outside Projects may
            not be observed.
          </p>
        </ProjectsCard>
      </section>
    </article>
  )
}
