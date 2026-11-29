import type { ReactNode } from 'react'
import type {
  EngagementChangelogResponse,
  PortalBaseline,
  PortalChangeOrder,
  PortalDeliverable,
  PortalDocument,
  PortalEngagement,
  PortalEngagementSummary,
  PortalInvoice,
  PortalRequest,
} from '@876/projects/customers'
import { ApprovalDecisionForm } from './approval-decision-form.js'
import {
  CLIENT_REQUEST_KINDS,
  formatPortalDay,
  formatPortalStatus,
  portalEngagementHref,
} from './constants.js'
import { PortalEmpty } from './portal-states.js'

type FormAction = (formData: FormData) => Promise<void>

const CARD = 'space-y-2 rounded border p-4'

function List({ items }: { items: readonly string[] }): ReactNode {
  if (items.length === 0) return null
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-sm">
      {items.map((item, index) => (
        <li key={`${index}:${item}`}>{item}</li>
      ))}
    </ul>
  )
}

/** The projects the contact can reach, each with the capabilities they hold. */
export function PortalHomeView({
  baseHref,
  engagements,
}: {
  baseHref: string
  engagements: readonly PortalEngagementSummary[]
}): ReactNode {
  if (engagements.length === 0)
    return (
      <div className="mx-auto max-w-lg p-6">
        <PortalEmpty
          testId="portal-home-empty"
          message="You don’t have access to any projects right now. If you expected to, ask your contact to update your access."
        />
      </div>
    )
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6" data-testid="portal-home">
      <h1 className="text-xl font-semibold">Your projects</h1>
      <ul className="divide-y rounded border">
        {engagements.map((engagement) => (
          <li key={engagement.id} className="px-4 py-3">
            <a
              href={portalEngagementHref(baseHref, engagement.id)}
              className="text-primary font-medium hover:underline"
            >
              {engagement.name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function EngagementOverviewView({
  engagement,
}: {
  engagement: PortalEngagement
}): ReactNode {
  return (
    <dl
      className="grid gap-3 rounded border p-4 text-sm sm:grid-cols-3"
      data-testid="portal-overview"
    >
      <div>
        <dt className="text-muted-foreground text-xs">Status</dt>
        <dd className="font-medium">{formatPortalStatus(engagement.status)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground text-xs">Started</dt>
        <dd className="font-medium">{formatPortalDay(engagement.startsAt)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground text-xs">Target finish</dt>
        <dd className="font-medium">
          {formatPortalDay(engagement.targetEndAt)}
        </dd>
      </div>
    </dl>
  )
}

/** Scope baseline and change orders, each with its decision controls when one is pending. */
export function ScopeReviewView({
  baseline,
  changeOrders,
  onDecide,
}: {
  baseline: PortalBaseline | null
  changeOrders: readonly PortalChangeOrder[]
  onDecide: FormAction
}): ReactNode {
  return (
    <div className="space-y-6" data-testid="portal-scope">
      <section className={CARD} aria-labelledby="portal-baseline-heading">
        <h2 id="portal-baseline-heading" className="text-base font-semibold">
          Agreed scope
        </h2>
        {!baseline ? (
          <PortalEmpty
            testId="portal-baseline-empty"
            message="No scope has been shared with you yet."
          />
        ) : (
          <div className="space-y-3" data-testid="portal-baseline">
            <p className="text-muted-foreground text-xs">
              Version {baseline.sequence} ·{' '}
              {baseline.approved
                ? 'Approved'
                : baseline.pendingApproval
                  ? 'Awaiting your decision'
                  : 'Not yet approved'}
            </p>
            <div>
              <h3 className="text-sm font-medium">What is included</h3>
              {baseline.requirements.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nothing listed.</p>
              ) : (
                <ul className="space-y-2">
                  {baseline.requirements.map((requirement, index) => (
                    <li
                      key={`${index}:${requirement.title}`}
                      className="text-sm"
                    >
                      <span className="font-medium">{requirement.title}</span>
                      <List items={requirement.acceptance} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {baseline.deliverables.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Deliverables</h3>
                <List items={baseline.deliverables.map((item) => item.name)} />
              </div>
            ) : null}
            {baseline.exclusions.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Not included</h3>
                <List items={baseline.exclusions} />
              </div>
            ) : null}
            {baseline.assumptions.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Assumptions</h3>
                <List items={baseline.assumptions} />
              </div>
            ) : null}
            <ApprovalDecisionForm
              approval={baseline.pendingApproval}
              onDecide={onDecide}
              approveLabel="Approve scope"
              declineLabel="Decline scope"
            />
          </div>
        )}
      </section>

      <section
        className="space-y-3"
        aria-labelledby="portal-change-orders-heading"
      >
        <h2
          id="portal-change-orders-heading"
          className="text-base font-semibold"
        >
          Proposed changes
        </h2>
        {changeOrders.length === 0 ? (
          <PortalEmpty
            testId="portal-change-orders-empty"
            message="There are no changes waiting for you."
          />
        ) : (
          changeOrders.map((order) => (
            <article
              key={order.id}
              className={CARD}
              data-testid={`portal-change-order-${order.id}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  {order.key} · {order.title}
                </h3>
                <span className="text-muted-foreground text-xs">
                  {formatPortalStatus(order.status)}
                </span>
              </div>
              <p className="text-sm">Schedule: {order.scheduleImpact}</p>
              {order.hasQuote ? (
                <p className="text-muted-foreground text-xs">
                  This change comes with a price. Approving it needs spend
                  approval.
                </p>
              ) : null}
              {order.scopeChanges.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-5 text-sm">
                  {order.scopeChanges.map((change, index) => (
                    <li key={`${index}:${change.title}`}>
                      {change.kind}: {change.title ?? 'Change'}
                    </li>
                  ))}
                </ul>
              ) : null}
              {order.dependenciesOnClient.length > 0 ? (
                <div>
                  <h4 className="text-xs font-medium">We need from you</h4>
                  <List items={order.dependenciesOnClient} />
                </div>
              ) : null}
              <ApprovalDecisionForm
                approval={order.pendingApproval}
                onDecide={onDecide}
                approveLabel="Approve change"
                declineLabel="Decline change"
              />
            </article>
          ))
        )}
      </section>
    </div>
  )
}

export function DeliverablesReviewView({
  deliverables,
  onDecide,
}: {
  deliverables: readonly PortalDeliverable[]
  onDecide: FormAction
}): ReactNode {
  if (deliverables.length === 0)
    return (
      <PortalEmpty
        testId="portal-deliverables-empty"
        message="Nothing has been shared for review yet."
      />
    )
  return (
    <div className="space-y-3" data-testid="portal-deliverables">
      {deliverables.map((item) => (
        <article
          key={item.id}
          className={CARD}
          data-testid={`portal-deliverable-${item.id}`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">{item.name}</h2>
            <span className="text-muted-foreground text-xs">
              {formatPortalStatus(item.status)}
            </span>
          </div>
          {item.description ? (
            <p className="text-sm">{item.description}</p>
          ) : null}
          <p className="text-muted-foreground text-xs">
            Target: {formatPortalDay(item.targetAt)}
          </p>
          {item.previewUrl ? (
            <a
              href={item.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary text-sm hover:underline"
            >
              Open preview
            </a>
          ) : null}
          <ApprovalDecisionForm
            approval={item.pendingApproval}
            onDecide={onDecide}
            approveLabel="Accept"
            declineLabel="Reject"
            allowConditional={false}
          />
        </article>
      ))}
    </div>
  )
}

export function RequestsView({
  requests,
  onSubmit,
}: {
  requests: readonly PortalRequest[]
  onSubmit: FormAction
}): ReactNode {
  return (
    <div className="space-y-6" data-testid="portal-requests">
      <form
        action={onSubmit}
        className="space-y-3 rounded border p-4"
        data-testid="portal-request-form"
      >
        <h2 className="text-base font-semibold">Send a request</h2>
        <label className="block text-sm">
          <span className="text-muted-foreground text-xs">
            What kind of request is it?
          </span>
          <select
            name="classification"
            defaultValue="inquiry"
            className="bg-background mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          >
            {CLIENT_REQUEST_KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-muted-foreground text-xs">Subject</span>
          <input
            name="subject"
            required
            maxLength={300}
            className="bg-background mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted-foreground text-xs">Details</span>
          <textarea
            name="body"
            required
            rows={5}
            className="bg-background mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="submit"
          className="bg-primary text-primary-foreground rounded px-3 py-1.5 text-xs font-medium hover:opacity-90"
        >
          Send request
        </button>
      </form>
      <section className="space-y-3" aria-labelledby="portal-requests-heading">
        <h2 id="portal-requests-heading" className="text-base font-semibold">
          Your requests
        </h2>
        {requests.length === 0 ? (
          <PortalEmpty
            testId="portal-requests-empty"
            message="You haven’t sent any requests yet."
          />
        ) : (
          <ul
            className="divide-y rounded border"
            data-testid="portal-requests-list"
          >
            {requests.map((item) => (
              <li key={item.id} className="space-y-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    #{item.number} {item.subject}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatPortalStatus(item.status)}
                  </span>
                </div>
                {item.body ? (
                  <p className="text-muted-foreground">{item.body}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export function DocumentsView({
  documents,
}: {
  documents: readonly PortalDocument[]
}): ReactNode {
  if (documents.length === 0)
    return (
      <PortalEmpty
        testId="portal-documents-empty"
        message="No documents have been shared with you yet."
      />
    )
  return (
    <ul className="divide-y rounded border" data-testid="portal-documents">
      {documents.map((doc) => (
        <li
          key={doc.id}
          className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm"
        >
          <span className="font-medium">{doc.title}</span>
          <span className="text-muted-foreground text-xs">
            {formatPortalStatus(doc.status)} · updated{' '}
            {formatPortalDay(doc.updatedAt)}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function InvoicesView({
  invoices,
}: {
  invoices: readonly PortalInvoice[]
}): ReactNode {
  if (invoices.length === 0)
    return (
      <PortalEmpty
        testId="portal-invoices-empty"
        message="There are no invoices to show."
      />
    )
  return (
    <div className="overflow-x-auto rounded border">
      <table className="w-full text-left text-sm" data-testid="portal-invoices">
        <thead className="bg-muted/40 text-muted-foreground border-b text-xs uppercase">
          <tr>
            <th className="px-3 py-2">Invoice</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Due</th>
            <th className="px-3 py-2 text-right">Total</th>
            <th className="px-3 py-2 text-right">Amount due</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {invoices.map((invoice) => (
            <tr key={invoice.id}>
              <td className="px-3 py-2 font-medium">
                {invoice.number}
                {invoice.subject ? (
                  <span className="text-muted-foreground block text-xs font-normal">
                    {invoice.subject}
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2">
                {formatPortalStatus(invoice.status)}
              </td>
              <td className="px-3 py-2">{formatPortalDay(invoice.dueAt)}</td>
              {/* Amounts are Billing's decimal strings, shown as received. */}
              <td className="px-3 py-2 text-right tabular-nums">
                {invoice.totalAmount} {invoice.currency}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {invoice.amountDue} {invoice.currency}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function safePortalHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? raw
      : null
  } catch {
    return null
  }
}

export function PortalChangelogView({
  changelog,
}: {
  changelog: EngagementChangelogResponse
}): ReactNode {
  if (changelog.entries.length === 0)
    return (
      <PortalEmpty
        testId="portal-changelog-empty"
        message="No accepted deliverables have been published to the changelog yet."
      />
    )
  return (
    <div className="space-y-3" data-testid="portal-changelog">
      {changelog.entries.map((entry) => {
        const previewHref = safePortalHttpUrl(entry.previewUrl)
        return (
          <article
            key={entry.deliverableId}
            className={CARD}
            data-testid={`portal-changelog-entry-${entry.deliverableId}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">{entry.name}</h2>
              <span className="text-muted-foreground text-xs">
                Accepted {formatPortalDay(entry.acceptedAt)}
                {entry.approvalDecision
                  ? ` · ${formatPortalStatus(entry.approvalDecision)}`
                  : ''}
              </span>
            </div>
            {entry.description ? (
              <p className="text-sm">{entry.description}</p>
            ) : null}
            {entry.approvalExceptions ? (
              <p className="text-muted-foreground text-xs">
                Conditions: {entry.approvalExceptions}
              </p>
            ) : null}
            {entry.goal ? (
              <p className="text-muted-foreground text-xs">
                Goal: {entry.goal.name}
              </p>
            ) : null}
            {entry.release ? (
              <p className="text-muted-foreground text-xs">
                Release: {entry.release.name}
                {entry.release.releasedAt !== null
                  ? ` (${formatPortalDay(entry.release.releasedAt)})`
                  : ''}
              </p>
            ) : null}
            {entry.issues.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-5 text-sm">
                {entry.issues.map((issue) => (
                  <li key={issue.id}>
                    {issue.identifier}: {issue.title}
                  </li>
                ))}
              </ul>
            ) : null}
            {previewHref ? (
              <a
                href={previewHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary text-sm hover:underline"
              >
                Open preview
              </a>
            ) : null}
          </article>
        )
      })}
    </div>
  )
}
