import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type {
  ApprovalDto,
  ChangeOrderDto,
  EngagementDto,
  EstimatorContextResult,
  ScopeBaselineDto,
  DelegationAuthorizationResult,
} from '@876/projects/customers'
import {
  approvalsCentreHref,
  engagementDetailHref,
  requestDetailHref,
} from '../data/hrefs.js'
import {
  APPROVAL_KINDS,
  formatApprovalKind,
  formatChangeOrderStatus,
  formatScopeChangeKind,
  formatUnixDay,
  getAllowedChangeOrderTransitions,
  isApprovedChangeOrderStatus,
  isEditableChangeOrderStatus,
  isEstimatableChangeOrderStatus,
} from './constants.js'
import { CustomersTabs } from './customers-tabs.js'
import {
  ApprovalDecisionBadge,
  ChangeOrderStatusBadge,
  DelegationAuthorizationBadge,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type ChangeOrderEditorViewProps = {
  changeOrder: ChangeOrderDto
  engagement?: EngagementDto | null
  baselines?: readonly ScopeBaselineDto[]
  estimatorContext?: EstimatorContextResult | null
  delegation?: DelegationAuthorizationResult | null
  approvals?: readonly ApprovalDto[]
  onUpdateChangeOrder: FormAction
  onRunEstimate: FormAction
  onTransitionChangeOrder: FormAction
  onLinkIssues: FormAction
  onCreateQuote: FormAction
  onRequestApproval: FormAction
  onPromoteToBaseline: FormAction
}

function serializeScopeChangesForEditor(
  scopeChanges: ChangeOrderDto['impact']['scopeChanges']
): string {
  return scopeChanges
    .map((item) => {
      const target = item.requirementId ?? item.title ?? ''
      const acceptance = item.acceptance.join('; ')
      return acceptance
        ? `${item.kind} | ${target} | ${acceptance}`
        : `${item.kind} | ${target}`
    })
    .join('\n')
}

export function ChangeOrderEditorView({
  changeOrder,
  engagement = null,
  baselines = [],
  estimatorContext = null,
  delegation = null,
  approvals = [],
  onUpdateChangeOrder,
  onRunEstimate,
  onTransitionChangeOrder,
  onLinkIssues,
  onCreateQuote,
  onRequestApproval,
  onPromoteToBaseline,
}: ChangeOrderEditorViewProps): ReactNode {
  const editable =
    isEditableChangeOrderStatus(changeOrder.status) &&
    changeOrder.toBaselineId === null
  const estimatable =
    isEstimatableChangeOrderStatus(changeOrder.status) &&
    changeOrder.toBaselineId === null
  const promotable =
    isApprovedChangeOrderStatus(changeOrder.status) &&
    changeOrder.toBaselineId === null
  const allowedTransitions = getAllowedChangeOrderTransitions(
    changeOrder.status
  )
  const baselineById = new Map(baselines.map((b) => [b.id, b]))
  const fromBaseline = baselineById.get(changeOrder.fromBaselineId)
  const toBaseline = changeOrder.toBaselineId
    ? baselineById.get(changeOrder.toBaselineId)
    : undefined
  const linkedIssues = estimatorContext?.context.linkedIssues ?? []
  const isDelegationAuthorized = delegation ? delegation.authorized : true
  const hasMatchingValidApproval = approvals.some(
    (approval) =>
      approval.subjectId === changeOrder.id &&
      approval.subjectHash === changeOrder.subjectHash &&
      (approval.decision === 'approved' || approval.decision === 'conditional')
  )

  return (
    <div className="space-y-6" data-testid="change-order-editor-view">
      <CustomersTabs />

      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div>
          <div className="text-muted-foreground text-xs">
            <a
              href={engagementDetailHref(changeOrder.engagementId)}
              className="text-primary hover:underline"
            >
              {engagement
                ? `${engagement.key} — ${engagement.name}`
                : changeOrder.engagementId}
            </a>{' '}
            / {changeOrder.key}
          </div>
          <PageTitle className="mt-1">
            {changeOrder.key} — {changeOrder.title}
          </PageTitle>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ChangeOrderStatusBadge status={changeOrder.status} />
          <DelegationAuthorizationBadge authorized={isDelegationAuthorized} />
          {changeOrder.quoteId ? (
            <span className="text-muted-foreground inline-flex items-center rounded border px-2 py-0.5 text-xs">
              Quote: {changeOrder.quoteId}
            </span>
          ) : null}
        </div>
      </div>

      <dl className="grid gap-3 rounded border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-muted-foreground text-xs">From baseline</dt>
          <dd className="font-medium">
            {fromBaseline
              ? `v${fromBaseline.sequence} (${fromBaseline.id})`
              : changeOrder.fromBaselineId}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Promoted baseline</dt>
          <dd className="font-medium">
            {changeOrder.toBaselineId
              ? toBaseline
                ? `v${toBaseline.sequence} (${toBaseline.id})`
                : changeOrder.toBaselineId
              : 'Not promoted yet'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">
            Engagement billing project
          </dt>
          <dd className="font-medium">
            {engagement?.billingProjectId ?? 'Not provisioned'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Subject hash</dt>
          <dd>
            <code
              data-testid="change-order-subject-hash"
              className="text-xs break-all"
            >
              {changeOrder.subjectHash}
            </code>
          </dd>
        </div>
      </dl>

      <section
        className="space-y-3 rounded border p-4"
        aria-labelledby="co-impact-heading"
        data-testid="change-order-impact-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="co-impact-heading" className="text-base font-medium">
              Non-monetary impact assessment
            </h3>
            <p className="text-muted-foreground text-xs">
              AI estimator writes draft scope, schedule, and hour effort only.
              Money amounts are never stored in Change Orders.
            </p>
          </div>
          {estimatable ? (
            <form action={onRunEstimate} data-testid="run-ai-estimate-form">
              <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                Draft AI estimate
              </button>
            </form>
          ) : null}
        </div>

        <div className="bg-muted/20 grid gap-3 rounded border p-3 text-xs sm:grid-cols-2">
          <div>
            <div className="text-foreground font-medium">Schedule impact</div>
            <div className="text-muted-foreground mt-1">
              {changeOrder.impact.scheduleImpact}
            </div>
          </div>
          <div>
            <div className="text-foreground font-medium">
              Effort estimate (hours)
            </div>
            <div className="text-muted-foreground mt-1">
              {changeOrder.impact.effortEstimate
                ? `${changeOrder.impact.effortEstimate.low}–${changeOrder.impact.effortEstimate.high} ${changeOrder.impact.effortEstimate.unit}`
                : 'Not estimated'}
            </div>
          </div>
          <div>
            <div className="text-foreground font-medium">
              Scope changes ({changeOrder.impact.scopeChanges.length})
            </div>
            {changeOrder.impact.scopeChanges.length === 0 ? (
              <div className="text-muted-foreground mt-1">None listed</div>
            ) : (
              <ul className="text-muted-foreground mt-1 list-disc pl-4">
                {changeOrder.impact.scopeChanges.map((item, idx) => (
                  <li key={idx}>
                    <span className="text-foreground font-medium">
                      [{formatScopeChangeKind(item.kind)}]
                    </span>{' '}
                    {item.title ?? item.requirementId ?? 'Item'}
                    {item.acceptance.length > 0
                      ? ` — ${item.acceptance.join('; ')}`
                      : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-2">
            <div>
              <div className="text-foreground font-medium">
                Risks ({changeOrder.impact.risks.length})
              </div>
              <div className="text-muted-foreground">
                {changeOrder.impact.risks.length > 0
                  ? changeOrder.impact.risks.join('; ')
                  : 'None'}
              </div>
            </div>
            <div>
              <div className="text-foreground font-medium">
                Client dependencies (
                {changeOrder.impact.dependenciesOnClient.length})
              </div>
              <div className="text-muted-foreground">
                {changeOrder.impact.dependenciesOnClient.length > 0
                  ? changeOrder.impact.dependenciesOnClient.join('; ')
                  : 'None'}
              </div>
            </div>
            <div>
              <div className="text-foreground font-medium">
                Open questions ({changeOrder.impact.openQuestions.length})
              </div>
              <div className="text-muted-foreground">
                {changeOrder.impact.openQuestions.length > 0
                  ? changeOrder.impact.openQuestions.join('; ')
                  : 'None'}
              </div>
            </div>
          </div>
        </div>

        {editable ? (
          <GuardedForm
            action={onUpdateChangeOrder}
            data-testid="update-change-order-form"
            className="space-y-3 border-t pt-3"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-2">
                Title
                <input
                  type="text"
                  name="title"
                  required
                  defaultValue={changeOrder.title}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Effort low (hours)
                <input
                  type="number"
                  min={0}
                  step="any"
                  name="effortLow"
                  defaultValue={changeOrder.impact.effortEstimate?.low ?? ''}
                  placeholder="e.g. 4"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Effort high (hours)
                <input
                  type="number"
                  min={0}
                  step="any"
                  name="effortHigh"
                  defaultValue={changeOrder.impact.effortEstimate?.high ?? ''}
                  placeholder="e.g. 8"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Schedule impact
                <input
                  type="text"
                  name="scheduleImpact"
                  defaultValue={changeOrder.impact.scheduleImpact}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Billing quote ID reference (optional)
                <input
                  type="text"
                  name="quoteId"
                  defaultValue={changeOrder.quoteId ?? ''}
                  placeholder="quo_..."
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Scope changes (one per line: kind | requirementId or title |
              acceptance1; acceptance2)
              <textarea
                name="scopeChanges"
                rows={3}
                defaultValue={serializeScopeChangesForEditor(
                  changeOrder.impact.scopeChanges
                )}
                placeholder="added | New SSO flow | Supports OIDC; Admin toggle"
                className={INPUT_CLASS}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Risks (one per line)
                <textarea
                  name="risks"
                  rows={2}
                  defaultValue={changeOrder.impact.risks.join('\n')}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Client dependencies (one per line)
                <textarea
                  name="dependenciesOnClient"
                  rows={2}
                  defaultValue={changeOrder.impact.dependenciesOnClient.join(
                    '\n'
                  )}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Open questions (one per line)
                <textarea
                  name="openQuestions"
                  rows={2}
                  defaultValue={changeOrder.impact.openQuestions.join('\n')}
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Save change order draft
            </button>
          </GuardedForm>
        ) : (
          <p
            className="text-muted-foreground text-xs"
            data-testid="change-order-readonly-note"
          >
            This change order is locked for draft edits in status{' '}
            {formatChangeOrderStatus(changeOrder.status)}.
          </p>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="co-transition-heading">
        <h3 id="co-transition-heading" className="text-base font-medium">
          Status transition
        </h3>

        {allowedTransitions.length === 0 ? (
          <p
            className="text-muted-foreground rounded border p-3 text-sm"
            data-testid="change-order-terminal-status"
          >
            This change order is in a terminal status (
            {formatChangeOrderStatus(changeOrder.status)}).
          </p>
        ) : (
          <form
            action={onTransitionChangeOrder}
            data-testid="transition-change-order-form"
            className="flex flex-wrap items-end gap-2 rounded border p-3"
          >
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Next status
              <select
                name="status"
                required
                defaultValue={allowedTransitions[0]}
                className={INPUT_CLASS}
              >
                {allowedTransitions.map((status) => (
                  <option key={status} value={status}>
                    {formatChangeOrderStatus(status)}
                  </option>
                ))}
              </select>
            </label>

            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Transition status
            </button>

            {allowedTransitions.includes('approved') &&
            !hasMatchingValidApproval ? (
              <span className="text-muted-foreground text-xs">
                Transitioning to Approved requires a matching Approval for the
                current subject hash.
              </span>
            ) : null}
          </form>
        )}
      </section>

      <section
        className="space-y-3 rounded border p-4"
        aria-labelledby="co-issues-heading"
        data-testid="change-order-issues-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="co-issues-heading" className="text-base font-medium">
            Linked Issues &amp; Delegation Authorization (
            {changeOrder.issueIds.length})
          </h3>
          <DelegationAuthorizationBadge authorized={isDelegationAuthorized} />
        </div>

        {delegation && !delegation.authorized ? (
          <div
            className="border-destructive/40 bg-destructive/10 text-destructive rounded border p-3 text-xs"
            data-testid="delegation-blockers-list"
          >
            <div className="font-medium">
              Agent delegation is blocked until all linked Change Orders are
              approved:
            </div>
            <ul className="mt-1 list-disc pl-4">
              {delegation.blockedBy.map((blocker) => (
                <li key={`${blocker.issueId}-${blocker.changeOrderId}`}>
                  Issue {blocker.issueId} blocked by {blocker.key} (
                  {formatChangeOrderStatus(blocker.status)})
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {changeOrder.issueIds.length === 0 ? (
          <p
            className="text-muted-foreground text-sm"
            data-testid="change-order-issues-empty"
          >
            No issues linked to this change order yet.
          </p>
        ) : linkedIssues.length > 0 ? (
          <div className="overflow-x-auto rounded border">
            <Table data-testid="change-order-issues-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Issue</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linkedIssues.map((issue) => (
                  <TableRow key={issue.id}>
                    <TableCell className="font-medium whitespace-normal">
                      {issue.identifier} — {issue.title}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {issue.typeKey}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {issue.status}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <ul
            className="flex flex-wrap gap-2 text-xs"
            data-testid="change-order-issue-ids-list"
          >
            {changeOrder.issueIds.map((issueId) => (
              <li key={issueId} className="rounded border px-2 py-1">
                <code>{issueId}</code>
              </li>
            ))}
          </ul>
        )}

        {editable ? (
          <GuardedForm
            action={onLinkIssues}
            data-testid="link-change-order-issues-form"
            className="flex flex-wrap items-end gap-2 border-t pt-3"
          >
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Issue IDs (comma or newline separated)
              <input
                type="text"
                name="issueIds"
                placeholder="iss_1, iss_2"
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Mode
              <select name="mode" defaultValue="add" className={INPUT_CLASS}>
                <option value="add">Add to linked</option>
                <option value="replace">Replace linked</option>
              </select>
            </label>

            <button type="submit" className={SECONDARY_BUTTON_CLASS}>
              Link issues
            </button>
          </GuardedForm>
        ) : null}

        {changeOrder.clientRequestIds.length > 0 ? (
          <div
            className="border-t pt-3 text-xs"
            data-testid="change-order-requests-section"
          >
            <span className="text-foreground font-medium">
              Linked client requests:
            </span>{' '}
            {changeOrder.clientRequestIds.map((requestId, index) => (
              <span key={requestId}>
                {index > 0 ? ', ' : ''}
                <a
                  href={requestDetailHref(requestId)}
                  className="text-primary hover:underline"
                >
                  {requestId}
                </a>
              </span>
            ))}
          </div>
        ) : null}
      </section>

      <section
        className="space-y-3 rounded border p-4"
        aria-labelledby="co-quote-heading"
        data-testid="change-order-quote-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="co-quote-heading" className="text-base font-medium">
              Billing quote
            </h3>
            <p className="text-muted-foreground text-xs">
              Quotes are created directly in Billing using the engagement&apos;s{' '}
              <code>billingProjectId</code>. Only the resulting{' '}
              <code>quoteId</code> reference is stored here.
            </p>
          </div>
          {changeOrder.quoteId ? (
            <span
              className="rounded border px-2 py-0.5 text-xs font-medium"
              data-testid="change-order-quote-id"
            >
              Linked quote: {changeOrder.quoteId}
            </span>
          ) : null}
        </div>

        {!engagement?.billingProjectId ? (
          <p
            className="border-warn-line bg-warn-soft text-warn-fg rounded border p-3 text-xs"
            data-testid="missing-billing-project-warning"
          >
            This engagement does not have a <code>billingProjectId</code> yet.
            Set or transition the engagement on{' '}
            <a
              href={engagementDetailHref(changeOrder.engagementId)}
              className="underline"
            >
              the engagement page
            </a>{' '}
            before creating a Billing quote.
          </p>
        ) : null}

        {editable ? (
          <GuardedForm
            action={onCreateQuote}
            data-testid="create-change-order-quote-form"
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Line description
                <input
                  type="text"
                  name="description"
                  required
                  defaultValue={changeOrder.title}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Quantity
                <input
                  type="number"
                  name="quantity"
                  min={1}
                  required
                  defaultValue="1"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Unit amount (minor units, sent to Billing)
                <input
                  type="text"
                  name="unitAmount"
                  placeholder="e.g. 50000"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Currency
                <input
                  type="text"
                  name="currency"
                  maxLength={3}
                  defaultValue={engagement?.customer?.defaultCurrency ?? 'USD'}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Billing price ID (optional)
                <input
                  type="text"
                  name="priceId"
                  placeholder="prc_..."
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Billing item ID (optional)
                <input
                  type="text"
                  name="itemId"
                  placeholder="itm_..."
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Notes
                <input
                  type="text"
                  name="notes"
                  placeholder="Optional quote notes"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Terms
                <input
                  type="text"
                  name="terms"
                  placeholder="Optional quote terms"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            {changeOrder.quoteId ? (
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" name="replace" defaultChecked />
                Replace existing linked quote ({changeOrder.quoteId})
              </label>
            ) : null}

            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              {changeOrder.quoteId
                ? 'Replace Billing quote'
                : 'Create Billing quote'}
            </button>
          </GuardedForm>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          className="space-y-3 rounded border p-4"
          aria-labelledby="co-approvals-heading"
          data-testid="change-order-approvals-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="co-approvals-heading" className="text-base font-medium">
              Approvals ({approvals.length})
            </h3>
            <a
              href={approvalsCentreHref()}
              className="text-primary text-xs hover:underline"
            >
              All approvals
            </a>
          </div>

          {approvals.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              No approval records requested for this change order yet.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="change-order-approvals-list">
              {approvals.map((approval) => (
                <li
                  key={approval.id}
                  className="space-y-1 rounded border p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {formatApprovalKind(approval.kind)} approval (
                      {approval.id})
                    </span>
                    <ApprovalDecisionBadge decision={approval.decision} />
                  </div>
                  <div className="text-muted-foreground">
                    Hash: <code>{approval.subjectHash}</code>
                    {approval.subjectHash !== changeOrder.subjectHash
                      ? ' (stale vs current change order)'
                      : ''}
                  </div>
                  {approval.exceptions ? (
                    <div className="text-warn-fg">
                      Exceptions: {approval.exceptions}
                    </div>
                  ) : null}
                  <div className="text-muted-foreground">
                    Requested {formatUnixDay(approval.requestedAt)}
                    {approval.decidedAt
                      ? ` · Decided ${formatUnixDay(approval.decidedAt)}`
                      : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <GuardedForm
            action={onRequestApproval}
            data-testid="request-change-order-approval-form"
            className="flex flex-wrap items-end gap-2 border-t pt-3"
          >
            <input type="hidden" name="subjectType" value="change_order" />
            <input type="hidden" name="subjectId" value={changeOrder.id} />
            <input
              type="hidden"
              name="subjectHash"
              value={changeOrder.subjectHash}
            />

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Kind
              <select
                name="kind"
                defaultValue="internal"
                className={INPUT_CLASS}
              >
                {APPROVAL_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {formatApprovalKind(kind)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Approver contact ID (optional)
              <input
                type="text"
                name="approverContactId"
                placeholder="con_..."
                className={INPUT_CLASS}
              />
            </label>

            <button type="submit" className={SECONDARY_BUTTON_CLASS}>
              Request approval
            </button>
          </GuardedForm>
        </section>

        <section
          className="space-y-3 rounded border p-4"
          aria-labelledby="co-promote-heading"
          data-testid="promote-change-order-section"
        >
          <h3 id="co-promote-heading" className="text-base font-medium">
            Promote to next Scope Baseline
          </h3>

          {changeOrder.toBaselineId ? (
            <p
              className="bg-muted/20 rounded border p-3 text-sm"
              data-testid="change-order-promoted-baseline"
            >
              Promoted to baseline{' '}
              <code>
                {toBaseline
                  ? `v${toBaseline.sequence} (${changeOrder.toBaselineId})`
                  : changeOrder.toBaselineId}
              </code>
              .
            </p>
          ) : promotable ? (
            <GuardedForm
              action={onPromoteToBaseline}
              data-testid="promote-change-order-form"
              className="space-y-3"
            >
              <p className="text-muted-foreground text-xs">
                Creates the next immutable Scope Baseline (v+1) from the latest
                baseline and this change order without modifying prior
                baselines.
              </p>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Additional requirement issue IDs (optional)
                <input
                  type="text"
                  name="requirementIssueIds"
                  placeholder="iss_1, iss_2"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Remove requirement issue IDs (optional)
                <input
                  type="text"
                  name="removeIssueIds"
                  placeholder="iss_old"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  name="linkChangeOrderApproval"
                  defaultChecked={hasMatchingValidApproval}
                />
                Carry change order approval to promoted baseline
              </label>

              <button type="submit" className={PRIMARY_BUTTON_CLASS}>
                Promote to next Scope Baseline
              </button>
            </GuardedForm>
          ) : (
            <p className="text-muted-foreground text-xs">
              Approve this change order before promoting it to the next Scope
              Baseline.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
