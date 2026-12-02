import Link from 'next/link'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Badge } from '@/design-system/primitives/badge'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { docsKeyByEntity, docsPageHref } from '@/features/docs/docs-tree'
import { Skeleton } from '@/design-system/data/skeleton'
import { Callout } from '@/design-system/data/callout'

type Props = {
  params: Promise<{ projectId: string; issueRef: string }>
  searchParams: Promise<{ run?: string }>
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

const sectionTitle = 'text-fg mb-2 text-small font-medium'

export default async function ChangeTourPage({ params, searchParams }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, issueRef } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/activity`
  return (
    <Page>
      <PageBack href={base} label="Activity" />
      <ProjectBreadcrumb
        projectId={projectId}
        section={{ label: 'Activity', href: base }}
      />
      <ProjectTabs projectId={projectId} />
      <PageHeader>
        <PageTitle>Change Tour</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <TourData
          orgId={orgId}
          projectId={projectId}
          issueRef={issueRef}
          searchParams={searchParams}
        />
      </Suspense>
    </Page>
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
      <Callout
        tone="negative"
        role="alert"
        label="Change Tour could not be loaded"
      >
        {result.error.message}
      </Callout>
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
        <p className="text-fg-muted text-small">
          {tour.issue.identifier} · Run {tour.run.number} · {tour.run.status}
        </p>
        <h2 className="text-fg text-heading mt-2 font-medium">
          {tour.issue.title}
        </h2>
        {tour.plan ? (
          <p className="text-fg text-small mt-2">Plan goal: {tour.plan.goal}</p>
        ) : (
          <p className="text-fg-muted text-small mt-2">No plan recorded.</p>
        )}
      </header>
      {sections.map(([title, body]) => (
        <section key={title}>
          <h3 className={sectionTitle}>{title}</h3>
          <p className="text-fg text-small whitespace-pre-wrap">{body}</p>
        </section>
      ))}
      <section>
        <h3 className={sectionTitle}>Key code areas</h3>
        {tour.codeAreas.length ? (
          <ul className="text-fg text-small flex list-inside list-disc flex-col gap-1">
            {tour.codeAreas.map((path) => (
              <li key={path} className="font-mono break-all">
                {path}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-small">No change set recorded.</p>
        )}
      </section>
      <section>
        <h3 className={sectionTitle}>Plan versus actual</h3>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h4 className="text-fg text-small font-medium">Planned</h4>
            <p className="text-fg text-small mt-1">
              {tour.plan?.goal || 'No plan recorded.'}
            </p>
          </div>
          <div>
            <h4 className="text-fg text-small font-medium">Actual</h4>
            <p className="text-fg text-small mt-1">{tour.whatChanged}</p>
          </div>
        </div>
        <div className="mt-3">
          {tour.deviations.length ? (
            <ul className="text-fg text-small flex flex-col gap-2">
              {tour.deviations.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>: {item.explanation}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-small">No deviations recorded.</p>
          )}
        </div>
      </section>
      {tour.decisions.length ? (
        <section>
          <h3 className={sectionTitle}>Decisions</h3>
          <ul className="text-fg text-small flex flex-col gap-2">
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
          <ul className="text-fg text-small flex flex-col gap-2">
            {tour.verification.map((item, index) => (
              <li
                key={`${item.name}:${index}`}
                className="flex flex-wrap items-center gap-2"
              >
                <Badge variant="dot" tone="neutral">
                  {item.status}
                </Badge>{' '}
                {item.name}
                {item.summary ? ` — ${item.summary}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-small">No checks recorded.</p>
        )}
      </section>
      {tour.entities.length ? (
        <section>
          <h3 className={sectionTitle}>Software affected</h3>
          <ul className="text-small flex flex-col gap-1">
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
          <ul className="text-fg text-small flex list-inside list-disc flex-col gap-1">
            {tour.followUp.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.links.length ? (
        <section>
          <h3 className={sectionTitle}>Development links</h3>
          <ul className="text-small flex flex-col gap-1">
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
          className="border-line text-small border-t pt-4"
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
