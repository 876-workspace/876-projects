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
import { ProjectTabs } from '../../../_components/project-tabs'
import { SaveChangeTour } from '@/features/software/components/save-change-tour'
import { canAccess } from '@/lib/auth/access-context'

type Props = {
  params: Promise<{ projectId: string; issueRef: string }>
  searchParams: Promise<{ run?: string }>
}

export default async function ChangeTourPage({ params, searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, issueRef } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/software`
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href={base} label="Software" className="mb-4" />
      <ProjectTabs projectId={projectId} />
      <h1 className="876-page-title mb-5">Change Tour</h1>
      <Suspense
        fallback={
          <div
            className="bg-muted h-64 animate-pulse rounded-md"
            aria-label="Loading Change Tour"
          />
        }
      >
        <TourData
          orgId={orgId}
          projectId={projectId}
          issueRef={issueRef}
          searchParams={searchParams}
          canSave={canAccess(access, 'projects.edit')}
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
  canSave,
}: {
  orgId: string
  projectId: string
  issueRef: string
  searchParams: Props['searchParams']
  canSave: boolean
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
      <AppError
        title="Change Tour could not be loaded"
        error={result.error}
        variant="banner"
        showCode
      />
    )
  const tour = result.data
  const sections = [
    ['What changed', tour.whatChanged],
    ['Why', tour.why],
    ['How it works now', tour.howItWorksNow],
  ] as const
  return (
    <article className="max-w-4xl">
      <header className="mb-7 border-b pb-5">
        <p className="text-muted-foreground text-sm">
          {tour.issue.identifier} · Run {tour.run.number} · {tour.run.status}
        </p>
        <h2 className="mt-2 text-lg font-semibold">{tour.issue.title}</h2>
        {tour.plan ? (
          <p className="mt-2 text-sm">Plan goal: {tour.plan.goal}</p>
        ) : (
          <p className="text-muted-foreground mt-2 text-sm">
            No plan recorded.
          </p>
        )}
      </header>
      {canSave ? (
        <SaveChangeTour
          projectId={projectId}
          issueRef={issueRef}
          runId={tour.run.id}
        />
      ) : null}
      {sections.map(([title, body]) => (
        <section key={title} className="mb-7">
          <h3 className="mb-2 font-semibold">{title}</h3>
          <p className="text-sm whitespace-pre-wrap">{body}</p>
        </section>
      ))}
      <section className="mb-7">
        <h3 className="mb-2 font-semibold">Key code areas</h3>
        {tour.codeAreas.length ? (
          <ul className="list-inside list-disc space-y-1 text-sm">
            {tour.codeAreas.map((path) => (
              <li key={path} className="font-mono break-all">
                {path}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            No change set recorded.
          </p>
        )}
      </section>
      <section className="mb-7">
        <h3 className="mb-2 font-semibold">Plan versus actual</h3>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h4 className="text-sm font-medium">Planned</h4>
            <p className="mt-1 text-sm">
              {tour.plan?.goal || 'No plan recorded.'}
            </p>
          </div>
          <div>
            <h4 className="text-sm font-medium">Actual</h4>
            <p className="mt-1 text-sm">{tour.whatChanged}</p>
          </div>
        </div>
        <div className="mt-3">
          {tour.deviations.length ? (
            <ul className="space-y-2 text-sm">
              {tour.deviations.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>: {item.explanation}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              No deviations recorded.
            </p>
          )}
        </div>
      </section>
      {tour.decisions.length ? (
        <section className="mb-7">
          <h3 className="mb-2 font-semibold">Decisions</h3>
          <ul className="space-y-2 text-sm">
            {tour.decisions.map((item) => (
              <li key={item.id}>
                <strong>{item.title}</strong>: {item.explanation}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="mb-7">
        <h3 className="mb-2 font-semibold">Verification</h3>
        {tour.verification.length ? (
          <ul className="space-y-2 text-sm">
            {tour.verification.map((item, index) => (
              <li key={`${item.name}:${index}`}>
                <Badge variant="outline">{item.status}</Badge> {item.name}
                {item.summary ? ` — ${item.summary}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No checks recorded.</p>
        )}
      </section>
      {tour.entities.length ? (
        <section className="mb-7">
          <h3 className="mb-2 font-semibold">Software affected</h3>
          <ul className="space-y-1 text-sm">
            {tour.entities.map((entity) => (
              <li key={entity.id}>
                <Link
                  className="underline"
                  href={`/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entity.key)}`}
                >
                  {entity.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.followUp.length ? (
        <section className="mb-7">
          <h3 className="mb-2 font-semibold">Known follow-up</h3>
          <ul className="list-inside list-disc text-sm">
            {tour.followUp.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.links.length ? (
        <section className="mb-7">
          <h3 className="mb-2 font-semibold">Development links</h3>
          <ul className="space-y-1 text-sm">
            {tour.links.map((link, index) => (
              <li key={index}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {link.label || link.kind}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {tour.otherRuns.length ? (
        <nav aria-label="Other Runs" className="border-t pt-4 text-sm">
          Other Runs:{' '}
          {tour.otherRuns.map((run) => (
            <Link
              key={run.id}
              className="ml-3 underline"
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
