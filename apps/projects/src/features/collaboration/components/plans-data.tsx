import Link from 'next/link'
import { notFound } from 'next/navigation'
import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'
import { Markdown } from '@876/ui/markdown'
import type { PlansQuery, DocumentLink } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { PlanForm } from './plan-form'
import { PlanActions } from './plan-actions'
import { RichDocView } from './richdoc-view'
import { mapMentionMembers } from '../mappers'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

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
      <ProjectsNotice
        title="Plans could not be loaded"
        description={result.error.message}
      />
    )
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  return (
    <div>
      {result.data.data.length === 0 ? (
        <p className="text-fg-muted py-12 text-center text-[12.5px]">
          No plans
        </p>
      ) : (
        <ul className="divide-line divide-y">
          {result.data.data.map((plan) => (
            <li
              key={plan.id}
              className="flex flex-wrap items-start justify-between gap-3 py-4"
            >
              <div className="min-w-0">
                <Link
                  href={`${base}/${encodeURIComponent(plan.id)}`}
                  className={`${linkClass} text-fg font-medium no-underline hover:underline`}
                >
                  {plan.title}
                </Link>
                {plan.summary ? (
                  <p className="text-fg-muted mt-1 max-w-2xl text-[12.5px]">
                    {plan.summary}
                  </p>
                ) : null}
                <p className="text-fg-muted mt-1 text-[11.5px]">
                  {planKindLabel(plan.kind)} ·{' '}
                  {new Date(plan.updatedAt * 1000).toLocaleDateString('en-GB', {
                    timeZone: 'UTC',
                  })}
                </p>
              </div>
              <span className="text-fg-muted text-[12.5px] capitalize">
                {plan.status}
              </span>
            </li>
          ))}
        </ul>
      )}
      {result.data.has_more ? (
        <Link
          className={`${linkClass} inline-block py-4 text-[12.5px]`}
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
      <ProjectsNotice
        title="The Plan could not be loaded"
        description={result.error.message}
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
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <article className="mx-auto w-full max-w-3xl py-2">
        <h1 className="projects-page-title mb-6">{plan.title}</h1>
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
        className="border-line flex flex-col gap-6 border-t pt-6 text-[12.5px] lg:sticky lg:top-6 lg:border-t-0 lg:border-l lg:pl-6"
        aria-label="Plan context"
      >
        <div>
          <h2 className="text-fg mb-2 font-medium">Plan context</h2>
          <p className="text-fg-muted capitalize">
            {planKindLabel(plan.kind)} · {plan.status}
          </p>
          <p className="text-fg-muted">Revision {plan.page.revisionCount}</p>
        </div>
        {canEdit ? <PlanActions projectId={projectId} plan={plan} /> : null}
        {plan.associations.length ? (
          <section>
            <h2 className="text-fg mb-2 font-medium">Related work</h2>
            <div className="flex flex-col gap-4">
              {RELATED_GROUPS.map((group) => {
                const links = plan.associations.filter(
                  (link) => link.targetType === group.key
                )
                if (!links.length) return null
                return (
                  <div key={group.key}>
                    <h3 className="text-fg-muted mb-1 text-[11.5px] font-medium">
                      {group.heading}
                    </h3>
                    <ul className="flex flex-col gap-3">
                      {links.map((link) => {
                        const href = targetHref(link)
                        const label =
                          link.title ??
                          `${link.targetType} unavailable (${link.targetId})`
                        return (
                          <li key={JSON.stringify(link)}>
                            <p className="text-fg-muted text-[11.5px]">
                              {link.targetType} · {link.relation}
                            </p>
                            {href ? (
                              <Link
                                href={href}
                                className={`${linkClass} break-words`}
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
            <h2 className="text-fg mb-2 font-medium">Pinned Run revisions</h2>
            <ul className="flex flex-col gap-2">
              {plan.pinnedRuns.map((run) => (
                <li key={run.id}>
                  <Link
                    className={`${linkClass} break-all`}
                    href={`/delivery/runs/${encodeURIComponent(run.id)}`}
                  >
                    {run.id}
                  </Link>
                  <p className="text-fg-muted text-[11.5px] break-all">
                    {run.planRevisionId}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section>
          <h2 className="text-fg mb-2 font-medium">Revisions</h2>
          {history.error ? (
            <ProjectsNotice
              title="Revisions could not be loaded"
              description={history.error.message}
            />
          ) : (
            <ol className="flex flex-col gap-3">
              {history.data.data.map((revision) => (
                <li key={revision.id} className="text-fg">
                  <p>{revision.title}</p>
                  <p className="text-fg-muted text-[11.5px]">
                    {revision.authorUserId
                      ? (members.labels[revision.authorUserId] ??
                        revision.authorUserId)
                      : revision.authorExecutionId
                        ? `AgentExecution ${revision.authorExecutionId}`
                        : 'Unknown editor'}
                  </p>
                  <p className="text-fg-muted text-[11.5px]">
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
            className={`${linkClass} mt-3 inline-block`}
            href={`/projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(plan.id)}`}
          >
            Full Wiki history
          </Link>
        </section>
      </aside>
    </div>
  )
}
