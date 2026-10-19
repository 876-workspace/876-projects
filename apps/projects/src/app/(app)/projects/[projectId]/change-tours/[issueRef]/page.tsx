import Link from 'next/link'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../../_components/project-tabs'
import { docsKeyByEntity, docsPageHref } from '@/features/docs/docs-tree'

type Props = {
  params: Promise<{ projectId: string; issueRef: string }>
  searchParams: Promise<{ run?: string }>
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

const sectionTitle = 'text-fg mb-2 text-[13.5px] font-medium'

export default async function ChangeTourPage({ params, searchParams }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, issueRef } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/activity`
  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href={base} className="hover:text-fg">
          Activity
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader title="Change Tour" />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <TourData
          orgId={orgId}
          projectId={projectId}
          issueRef={issueRef}
          searchParams={searchParams}
        />
      </Suspense>
    </div>
  )
}

async function TourData({
  orgId,
  projectId,
  issueRef,
  searchParams,
}: {
  orgId: string
  projectId: string
  issueRef: string
  searchParams: Props['searchParams']
}) {
  const query = await searchParams
  const result = await projects.software.changeTour(
    orgId,
    projectId,
    issueRef,
    query.run
  )
  if (result.error)
    return (
      <ProjectsNotice
        title="Change Tour could not be loaded"
        description={result.error.message}
      />
    )
  const tour = result.data
  const docsResult = await projects.docs.pages(orgId, projectId)
  const readerPageByEntity = docsKeyByEntity(
    docsResult.error ? [] : docsResult.data
  )
  const docsBase = `/projects/${encodeURIComponent(projectId)}/docs`
  const sections = [
    ['What changed', tour.whatChanged],
    ['Why', tour.why],
    ['How it works now', tour.howItWorksNow],
  ] as const
  return (
    <article className="flex max-w-4xl flex-col gap-7">
      <header className="border-line border-b pb-5">
        <p className="text-fg-muted text-[12.5px]">
          {tour.issue.identifier} · Run {tour.run.number} · {tour.run.status}
        </p>
        <h2 className="text-fg mt-2 text-[16px] font-medium">
          {tour.issue.title}
        </h2>
        {tour.plan ? (
          <p className="text-fg mt-2 text-[12.5px]">
            Plan goal: {tour.plan.goal}
          </p>
        ) : (
          <p className="text-fg-muted mt-2 text-[12.5px]">No plan recorded.</p>
        )}
      </header>
      {sections.map(([title, body]) => (
        <section key={title}>
          <h3 className={sectionTitle}>{title}</h3>
          <p className="text-fg text-[12.5px] whitespace-pre-wrap">{body}</p>
        </section>
      ))}
      <section>
        <h3 className={sectionTitle}>Key code areas</h3>
        {tour.codeAreas.length ? (
          <ul className="text-fg flex list-inside list-disc flex-col gap-1 text-[12.5px]">
            {tour.codeAreas.map((path) => (
              <li key={path} className="font-mono break-all">
                {path}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-[12.5px]">No change set recorded.</p>
        )}
      </section>
      <section>
        <h3 className={sectionTitle}>Plan versus actual</h3>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h4 className="text-fg text-[12.5px] font-medium">Planned</h4>
            <p className="text-fg mt-1 text-[12.5px]">
              {tour.plan?.goal || 'No plan recorded.'}
            </p>
          </div>
          <div>
            <h4 className="text-fg text-[12.5px] font-medium">Actual</h4>
            <p className="text-fg mt-1 text-[12.5px]">{tour.whatChanged}</p>
          </div>
        </div>
        <div className="mt-3">
          {tour.deviations.length ? (
            <ul className="text-fg flex flex-col gap-2 text-[12.5px]">
              {tour.deviations.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>: {item.explanation}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-[12.5px]">
              No deviations recorded.
            </p>
          )}
        </div>
      </section>
      {tour.decisions.length ? (
        <section>
          <h3 className={sectionTitle}>Decisions</h3>
          <ul className="text-fg flex flex-col gap-2 text-[12.5px]">
            {tour.decisions.map((item) => (
              <li key={item.id}>
                <strong>{item.title}</strong>: {item.explanation}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h3 className={sectionTitle}>Verification</h3>
        {tour.verification.length ? (
          <ul className="text-fg flex flex-col gap-2 text-[12.5px]">
            {tour.verification.map((item, index) => (
              <li
                key={`${item.name}:${index}`}
                className="flex flex-wrap items-center gap-2"
              >
                <StatusDot tone="neutral">{item.status}</StatusDot> {item.name}
                {item.summary ? ` — ${item.summary}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-[12.5px]">No checks recorded.</p>
        )}
      </section>
      {tour.entities.length ? (
        <section>
          <h3 className={sectionTitle}>Software affected</h3>
          <ul className="flex flex-col gap-1 text-[12.5px]">
            {tour.entities.map((entity) => (
              <li key={entity.id}>
                {readerPageByEntity.get(entity.id) ? (
                  <Link
                    className={linkClass}
                    href={docsPageHref(
                      docsBase,
                      readerPageByEntity.get(entity.id)!
                    )}
                  >
                    {entity.name}
                  </Link>
                ) : (
                  <span className="text-fg">{entity.name}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.followUp.length ? (
        <section>
          <h3 className={sectionTitle}>Known follow-up</h3>
          <ul className="text-fg flex list-inside list-disc flex-col gap-1 text-[12.5px]">
            {tour.followUp.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.links.length ? (
        <section>
          <h3 className={sectionTitle}>Development links</h3>
          <ul className="flex flex-col gap-1 text-[12.5px]">
            {tour.links.map((link, index) => (
              <li key={index}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  {link.label || link.kind}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.otherRuns.length ? (
        <nav
          aria-label="Other Runs"
          className="border-line border-t pt-4 text-[12.5px]"
        >
          Other Runs:{' '}
          {tour.otherRuns.map((run) => (
            <Link
              key={run.id}
              className={`ml-3 ${linkClass}`}
              href={`?run=${encodeURIComponent(run.id)}`}
            >
              #{run.number}
            </Link>
          ))}
        </nav>
      ) : null}
    </article>
  )
}
