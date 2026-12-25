import { recordDisplayName } from '@/lib/records/display-name'
import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { DocumentTextIcon } from '@/components/ui/icons'
import { parseStoredRichDoc } from '@/features/richdoc/format'
import { Markdown } from '@/components/ui/components/markdown'
import type { PlansQuery, DocumentLink } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { IconTile } from '@/design-system/primitives/icon-tile'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { DeliveryAuthor } from '@/features/delivery/components/delivery-author'
import { PlanForm } from './plan-form.js'
import { PlanActions } from './plan-actions.js'
import { PlanLineageData } from './plan-lineage-data.js'
import { PlanDocumentsData } from './plan-documents-data.js'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'
import { formatDateTime } from '@/features/projects/format-date'
import { PlanSectionNav } from './plan-section-nav.js'
import { RichDocView } from './richdoc-view.js'
import { PlanFeedbackPanel } from './plan-feedback-panel.js'
import { mapMentionMembers, planKindLabel } from '../mappers.js'
import { Callout } from '@/design-system/data/callout'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function targetHref(link: DocumentLink) {
  const id = encodeURIComponent(link.targetId)
  if (link.targetType === 'issue') return `/issues/${id}`
  if (link.targetType === 'goal') return `/goals/${id}`
  if (link.targetType === 'project') return `/projects/${id}`
  if (link.targetType === 'run') return `/runs/${id}`
  if (link.targetType === 'capture') return '/inbox?view=system%3Apromoted'
  return null
}

/**
 * Centralized Plans list query serialization.
 *
 * Every supported list filter (status, kind, goal) survives pagination;
 * only the cursor changes. Callers reset the cursor by omitting
 * `starting_after` when a filter changes.
 */
export function serializePlansQuery(query: Partial<PlansQuery>): string {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.kind) params.set('kind', query.kind)
  if (query.goalId) params.set('goalId', query.goalId)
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

/** Related work groups mirror the Plan work hierarchy: goals own issues. */
const RELATED_GROUPS = [
  { key: 'goal', heading: 'Goals' },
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
  const effectiveQuery = { status: 'active' as const, ...query }
  const result = await projects.plans.list(orgId, projectId, effectiveQuery)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Plans could not be loaded">
        {result.error.message}
      </Callout>
    )
  const base = `/projects/${encodeURIComponent(projectId)}/plans`
  const rows = result.data.data
  const uniqueStatuses = new Set(rows.map((plan) => plan.status))
  const uniqueKinds = new Set(rows.map((plan) => plan.kind))
  const foldStatus = rows.length >= 2 && uniqueStatuses.size === 1
  const foldKind = rows.length >= 2 && uniqueKinds.size === 1
  const foldedNote = [
    foldStatus && rows[0] ? `All ${rows[0].status}` : null,
    foldKind && rows[0] ? `All ${planKindLabel(rows[0].kind)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const columns = [
    { key: 'title', header: 'Plan' },
    ...(!foldStatus ? [{ key: 'status', header: 'Status' }] : []),
    ...(!foldKind ? [{ key: 'kind', header: 'Kind' }] : []),
    { key: 'revision', header: 'Revision', className: 'text-right' },
    { key: 'updated', header: 'Updated' },
  ]
  const previousHref = query.starting_after
    ? plansListHref(base, { ...effectiveQuery, starting_after: undefined })
    : null
  const nextHref =
    result.data.has_more && rows.at(-1)
      ? plansListHref(base, effectiveQuery, rows.at(-1)!.id)
      : null

  return (
    <div>
      {foldedNote ? (
        <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
          {foldedNote}
        </p>
      ) : null}
      <Table>
        <TableCaption className="sr-only">Plans</TableCaption>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.key} className={column.className}>
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-8">
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No plans match this view</EmptyTitle>
                    <EmptyDescription>
                      Adjust the filters or create a plan for this project.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            rows.map((plan) => (
              <RecordTableRow
                key={plan.id}
                href={`${base}/${encodeURIComponent(plan.id)}`}
              >
                <TableCell className="whitespace-normal">
                  <Link
                    href={`${base}/${encodeURIComponent(plan.id)}`}
                    className={`${linkClass} text-fg text-body font-medium no-underline hover:underline`}
                  >
                    {plan.title}
                  </Link>
                  {plan.summary ? (
                    <p className="text-fg-muted text-caption mt-1 max-w-prose truncate">
                      {plan.summary}
                    </p>
                  ) : null}
                </TableCell>
                {!foldStatus ? (
                  <TableCell>
                    {plan.status === 'active' ? (
                      <span className="text-fg-muted text-small capitalize">
                        {plan.status}
                      </span>
                    ) : (
                      <Badge
                        className={
                          plan.status === 'completed'
                            ? 'max-md:hidden'
                            : undefined
                        }
                        tone={
                          plan.status === 'completed' ? 'positive' : 'neutral'
                        }
                      >
                        {plan.status}
                      </Badge>
                    )}
                  </TableCell>
                ) : null}
                {!foldKind ? (
                  <TableCell className="text-fg-muted text-small">
                    {planKindLabel(plan.kind)}
                  </TableCell>
                ) : null}
                <TableCell className="text-right tabular-nums">
                  {plan.currentRevision}
                </TableCell>
                <TableCell className="text-fg-muted tabular-nums">
                  {new Date(plan.updatedAt * 1000).toLocaleDateString('en-GB', {
                    timeZone: 'UTC',
                  })}
                </TableCell>
              </RecordTableRow>
            ))
          )}
        </TableBody>
      </Table>
      <div className="px-card pt-2 pb-4">
        <DataTablePagination
          className="w-full"
          ariaLabel="Plans pagination"
          countLabel={`${rows.length} ${rows.length === 1 ? 'plan' : 'plans'} on this page`}
          previousHref={previousHref}
          nextHref={nextHref}
          previousLabel="First page"
          nextLabel="Next plans"
        />
      </div>
    </div>
  )
}

export async function PlanData({
  orgId,
  userId,
  projectId,
  planId,
  canEdit,
  editing = false,
}: {
  orgId: string
  userId?: string
  projectId: string
  planId: string
  canEdit: boolean
  editing?: boolean
}) {
  const result = await projects.plans.retrieve(orgId, projectId, planId)
  if (result.error?.code === 'projects/plan-not-found') notFound()
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The Plan could not be loaded"
      >
        {result.error.message}
      </Callout>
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
                planId: plan.id,
                kind: 'plan',
              }
            : null
        }
      />
    )
  }
  const [history, members, authorExecution] = await Promise.all([
    projects.plans.history(orgId, projectId, plan.id, { limit: 25 }),
    loadMemberLabels(orgId),
    plan.page.authorExecutionId
      ? projects.delivery.executions.retrieve(
          orgId,
          plan.page.authorExecutionId
        )
      : Promise.resolve(null),
  ])
  const richdoc =
    plan.page.contentFormat === 'richdoc'
      ? parseStoredRichDoc(plan.page.content)
      : null
  const traceItems: TraceLinkItem[] = [
    ...plan.associations.flatMap((assoc): TraceLinkItem[] => {
      if (assoc.targetType === 'software-entity') {
        return [
          {
            id: assoc.targetId,
            kind: 'context',
            label: recordDisplayName(
              assoc.title,
              'Context record',
              assoc.targetId
            ),
            href: `/projects/${encodeURIComponent(projectId)}/context`,
          },
        ]
      }
      if (assoc.targetType === 'issue') {
        return [
          {
            id: assoc.targetId,
            kind: 'issue',
            label: recordDisplayName(
              assoc.title,
              'Linked issue',
              assoc.targetId
            ),
            href: `/issues/${encodeURIComponent(assoc.targetId)}`,
          },
        ]
      }
      if (assoc.targetType === 'run') {
        return [
          {
            id: assoc.targetId,
            kind: 'run',
            label: recordDisplayName(assoc.title, 'Linked run', assoc.targetId),
            href: `/runs/${encodeURIComponent(assoc.targetId)}`,
          },
        ]
      }
      return []
    }),
    ...plan.pinnedRuns.map((run): TraceLinkItem => ({
      id: run.id,
      kind: 'run',
      label: 'Pinned run',
      href: `/runs/${encodeURIComponent(run.id)}`,
    })),
  ]
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <article className="mx-auto w-full max-w-3xl py-2">
        <RecordDetail.Header
          className="mb-6"
          media={
            <IconTile tone="violet" variant="solid" size="xl">
              <DocumentTextIcon aria-hidden="true" />
            </IconTile>
          }
          title={plan.title}
          back={{
            href: `/projects/${encodeURIComponent(projectId)}/plans`,
            label: 'Plans',
          }}
          meta={[
            planKindLabel(plan.kind),
            <DeliveryAuthor
              key="author"
              execution={authorExecution?.data ?? null}
              executionId={plan.page.authorExecutionId}
              userId={plan.page.authorUserId}
              userLabels={members.labels}
            />,
            `Updated ${formatDateTime(plan.updatedAt)}`,
          ]}
        />
        {traceItems.length > 0 ? (
          <div className="mb-6">
            <TracesToSection items={traceItems} title="Traces to" />
          </div>
        ) : null}
        {richdoc ? (
          <>
            <PlanSectionNav doc={richdoc} placement="inline" />
            <RichDocView
              value={richdoc}
              headingOffset={1}
              headingAnchors
              projectId={projectId}
              planContext={{
                planId: plan.id,
                title: plan.title,
                revision: plan.page.revisionCount,
                revisionId: plan.page.currentRevisionId ?? undefined,
              }}
              currentUserId={userId}
            />
          </>
        ) : (
          <Markdown content={normalizeDocumentNewlines(plan.page.body)} />
        )}
      </article>
      <aside
        className="border-line text-small flex flex-col gap-6 border-t pt-6 lg:sticky lg:top-6 lg:border-t-0 lg:border-l lg:pl-6"
        aria-label="Plan context"
      >
        {richdoc ? <PlanSectionNav doc={richdoc} placement="aside" /> : null}
        {richdoc && plan.page.currentRevisionId ? (
          <PlanFeedbackPanel
            projectId={projectId}
            planId={plan.id}
            revisionId={plan.page.currentRevisionId}
            doc={richdoc}
            canEdit={canEdit}
            planTitle={plan.title}
            revisionNumber={plan.page.revisionCount}
            currentUserId={userId}
          />
        ) : null}
        <div>
          <h2 className="text-fg mb-2 font-medium">Plan context</h2>
          <p className="text-fg-muted capitalize">
            {planKindLabel(plan.kind)} · {plan.status}
          </p>
          <p className="text-fg-muted">Revision {plan.page.revisionCount}</p>
        </div>
        {canEdit ? <PlanActions projectId={projectId} plan={plan} /> : null}
        <PlanLineageData orgId={orgId} plan={plan} canEdit={canEdit} />
        <Suspense fallback={null}>
          <PlanDocumentsData
            orgId={orgId}
            projectId={projectId}
            planId={plan.id}
          />
        </Suspense>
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
                    <h3 className="text-fg-muted text-caption mb-1 font-medium">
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
                            <p className="text-fg-muted text-caption">
                              {link.targetType} ·{' '}
                              {link.relation.replaceAll('_', ' ')}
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
                    href={`/runs/${encodeURIComponent(run.id)}`}
                  >
                    {run.id}
                  </Link>
                  <p className="text-fg-muted text-caption break-all">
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
            <Callout
              tone="negative"
              role="alert"
              label="Revisions could not be loaded"
            >
              {history.error.message}
            </Callout>
          ) : (
            <ol className="flex flex-col gap-3">
              {history.data.data.map((revision) => (
                <li key={revision.id} className="text-fg">
                  <p>{revision.title}</p>
                  <p className="text-fg-muted text-caption">
                    {revision.authorUserId
                      ? (members.labels[revision.authorUserId] ??
                        revision.authorUserId)
                      : null}
                    {revision.authorUserId && revision.authorExecutionId
                      ? ' · '
                      : null}
                    {revision.authorExecutionId ? (
                      <Link
                        className={linkClass}
                        href={`/runs/executions/${encodeURIComponent(revision.authorExecutionId)}`}
                      >
                        Agent execution
                      </Link>
                    ) : null}
                    {!revision.authorUserId && !revision.authorExecutionId
                      ? 'Unknown editor'
                      : null}
                  </p>
                  <p className="text-fg-muted text-caption">
                    {new Date(revision.createdAt * 1000).toLocaleString(
                      'en-GB',
                      { timeZone: 'UTC' }
                    )}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </aside>
    </div>
  )
}
