import Link from 'next/link'
import { notFound } from 'next/navigation'
import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'
import { Markdown } from '@876/ui/markdown'
import { AppError } from '@876/ui/app-error'
import type { PlansQuery, DocumentLink } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { PlanForm } from './plan-form'
import { PlanActions } from './plan-actions'
import { RichDocView } from './richdoc-view'
import { mapMentionMembers } from '../mappers'

function targetHref(link: DocumentLink) {
  const id = encodeURIComponent(link.targetId)
  if (link.targetType === 'issue') return `/issues/${id}`
  if (link.targetType === 'phase') return `/phases/${id}`
  if (link.targetType === 'project') return `/projects/${id}`
  if (link.targetType === 'run') return `/delivery/runs/${id}`
  if (link.targetType === 'capture') return '/inbox?status=promoted'
  return null
}

/** Human-readable Plan kind. The `phase-plan` value is one kind. */
export function planKindLabel(kind: string): string {
  if (kind === 'phase-plan') return 'Phase Plan'
  return kind
}

/**
 * Centralized Plans list query serialization.
 *
 * Every supported list filter (status, kind, phase) survives pagination;
 * only the cursor changes. Callers reset the cursor by omitting
 * `starting_after` when a filter changes.
 */
export function serializePlansQuery(query: Partial<PlansQuery>): string {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.kind) params.set('kind', query.kind)
  if (query.phaseId) params.set('phaseId', query.phaseId)
  if (query.limit !== undefined) params.set('limit', String(query.limit))
  if (query.starting_after) params.set('starting_after', query.starting_after)
  return params.toString()
}

export function plansListHref(
  base: string,
  query: Partial<PlansQuery>,
  cursor?: string
): string {
  const serialized = serializePlansQuery(
    cursor === undefined ? query : { ...query, starting_after: cursor }
  )
  return serialized ? `${base}?${serialized}` : base
}

/** Related work groups mirror the Plan work hierarchy: phases own issues. */
const RELATED_GROUPS = [
  { key: 'phase', heading: 'Phases' },
  { key: 'issue', heading: 'Issues' },
  { key: 'run', heading: 'Runs' },
  { key: 'project', heading: 'Projects' },
  { key: 'capture', heading: 'Captures' },
  { key: 'software-entity', heading: 'Software' },
] as const

export async function PlansData({
  orgId,
  projectId,
  query,
}: {
  orgId: string
  projectId: string
  query: Partial<PlansQuery>
}) {
  const result = await projects.plans.list(orgId, projectId, query)
  if (result.error)
    return (
      <AppError
        title="Plans could not be loaded"
        error={result.error}
        variant="banner"
      />
    )
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  return (
    <div>
      {result.data.data.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center">No plans</p>
      ) : (
        <ul className="divide-y">
          {result.data.data.map((plan) => (
            <li
              key={plan.id}
              className="flex flex-wrap items-start justify-between gap-3 py-4"
            >
              <div className="min-w-0">
                <Link
                  href={`${base}/${encodeURIComponent(plan.id)}`}
                  className="font-medium hover:underline"
                >
                  {plan.title}
                </Link>
                {plan.summary ? (
                  <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
                    {plan.summary}
                  </p>
                ) : null}
                <p className="text-muted-foreground mt-1 text-xs">
                  {planKindLabel(plan.kind)} ·{' '}
                  {new Date(plan.updatedAt * 1000).toLocaleDateString('en-GB', {
                    timeZone: 'UTC',
                  })}
                </p>
              </div>
              <span className="text-muted-foreground text-sm capitalize">
                {plan.status}
              </span>
            </li>
          ))}
        </ul>
      )}
      {result.data.has_more ? (
        <Link
          className="inline-block py-4 text-sm underline"
          href={plansListHref(base, query, result.data.data.at(-1)!.id)}
        >
          Next plans
        </Link>
      ) : null}
    </div>
  )
}

export async function PlanData({
  orgId,
  userId,
  projectId,
  planRef,
  canEdit,
  editing = false,
}: {
  orgId: string
  userId?: string
  projectId: string
  planRef: string
  canEdit: boolean
  editing?: boolean
}) {
  const result = await projects.plans.retrieve(orgId, projectId, planRef)
  if (result.error?.code === 'projects/wiki-page-not-found') notFound()
  if (result.error)
    return (
      <AppError
        title="The Plan could not be loaded"
        error={result.error}
        variant="banner"
      />
    )
  const plan = result.data
  if (editing && plan.kind !== 'implementation') {
    const members = await loadMemberLabels(orgId)
    return (
      <PlanForm
        projectId={projectId}
        plan={plan}
        members={mapMentionMembers(members.labels)}
        draftScope={
          userId
            ? {
                tenantId: orgId,
                userId,
                projectId,
                pageId: plan.page.id,
                kind: 'plan',
              }
            : null
        }
      />
    )
  }
  const [history, members] = await Promise.all([
    projects.plans.history(orgId, projectId, plan.id, { limit: 25 }),
    loadMemberLabels(orgId),
  ])
  const richdoc =
    plan.page.contentFormat === 'richdoc'
      ? parseStoredRichDoc(plan.page.content)
      : null
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_260px]">
      <article className="mx-auto w-full max-w-3xl py-4">
        <h1 className="mb-8 text-3xl font-semibold tracking-tight">
          {plan.title}
        </h1>
        {richdoc ? (
          <RichDocView
            value={richdoc}
            headingOffset={1}
            projectId={projectId}
          />
        ) : (
          <Markdown content={plan.page.body} />
        )}
      </article>
      <aside
        className="space-y-6 border-t pt-6 text-sm lg:sticky lg:top-6 lg:border-t-0 lg:border-l lg:pl-6"
        aria-label="Plan context"
      >
        <div>
          <h2 className="mb-2 font-medium">Plan context</h2>
          <p className="text-muted-foreground capitalize">
            {planKindLabel(plan.kind)} · {plan.status}
          </p>
          <p className="text-muted-foreground">
            Revision {plan.page.revisionCount}
          </p>
        </div>
        {canEdit ? <PlanActions projectId={projectId} plan={plan} /> : null}
        {plan.associations.length ? (
          <section>
            <h2 className="mb-2 font-medium">Related work</h2>
            <div className="space-y-4">
              {RELATED_GROUPS.map((group) => {
                const links = plan.associations.filter(
                  (link) => link.targetType === group.key
                )
                if (!links.length) return null
                return (
                  <div key={group.key}>
                    <h3 className="text-muted-foreground mb-1 text-xs font-medium">
                      {group.heading}
                    </h3>
                    <ul className="space-y-3">
                      {links.map((link) => {
                        const href = targetHref(link)
                        const label =
                          link.title ??
                          `${link.targetType} unavailable (${link.targetId})`
                        return (
                          <li key={JSON.stringify(link)}>
                            <p className="text-muted-foreground text-xs">
                              {link.targetType} · {link.relation}
                            </p>
                            {href ? (
                              <Link
                                href={href}
                                className="break-words underline"
                              >
                                {label}
                              </Link>
                            ) : (
                              <span className="break-words">{label}</span>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}
        {plan.pinnedRuns.length ? (
          <section>
            <h2 className="mb-2 font-medium">Pinned Run revisions</h2>
            <ul className="space-y-2">
              {plan.pinnedRuns.map((run) => (
                <li key={run.id}>
                  <Link
                    className="break-all underline"
                    href={`/delivery/runs/${encodeURIComponent(run.id)}`}
                  >
                    {run.id}
                  </Link>
                  <p className="text-muted-foreground text-xs break-all">
                    {run.planRevisionId}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section>
          <h2 className="mb-2 font-medium">Revisions</h2>
          {history.error ? (
            <AppError error={history.error} variant="banner" />
          ) : (
            <ol className="space-y-3">
              {history.data.data.map((revision) => (
                <li key={revision.id}>
                  <p>{revision.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {revision.authorUserId
                      ? (members.labels[revision.authorUserId] ??
                        revision.authorUserId)
                      : revision.authorExecutionId
                        ? `AgentExecution ${revision.authorExecutionId}`
                        : 'Unknown editor'}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {new Date(revision.createdAt * 1000).toLocaleString(
                      'en-GB',
                      { timeZone: 'UTC' }
                    )}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <Link
            className="mt-3 inline-block underline"
            href={`/projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(plan.id)}`}
          >
            Full Wiki history
          </Link>
        </section>
      </aside>
    </div>
  )
}
