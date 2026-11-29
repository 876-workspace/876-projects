import type { ReactNode } from 'react'
import type {
  EngagementCloseReadinessResponse,
  EngagementDto,
} from '@876/projects/customers'
import {
  formatApprovalDecision,
  formatClientRequestClassification,
  formatCloseReadinessBlockingCode,
  formatHandoverCategory,
  formatHandoverItemStatus,
} from './constants.js'
import {
  DESTRUCTIVE_BUTTON_CLASS,
  EngagementStatusBadge,
  type FormAction,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'

export type CloseEngagementPanelProps = {
  engagement: EngagementDto
  closeReadiness: EngagementCloseReadinessResponse
  onTransition?: FormAction
  onCloseEngagement: FormAction
}

export function CloseEngagementPanel({
  engagement,
  closeReadiness,
  onTransition,
  onCloseEngagement,
}: CloseEngagementPanelProps): ReactNode {
  const isClosed = engagement.status === 'closed'
  const showAdvanceToAftercare =
    onTransition && engagement.status === 'delivered'
  const showAdvanceToDelivered = onTransition && engagement.status === 'active'

  return (
    <section
      className="bg-card space-y-4 rounded-lg border p-5"
      data-testid="close-engagement-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">Close readiness & closure</h3>
            <EngagementStatusBadge status={closeReadiness.currentStatus} />
            {isClosed ? (
              <span className="bg-muted text-muted-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                Closed
              </span>
            ) : closeReadiness.canClose ? (
              <span
                className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                data-testid="close-ready-badge"
              >
                Ready to close
              </span>
            ) : (
              <span
                className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                data-testid="close-blocked-badge"
              >
                Blocked — resolve requirements first
              </span>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            Delivery workflow: delivered → aftercare → closed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showAdvanceToDelivered ? (
            <form action={onTransition} data-testid="transition-delivered-form">
              <input type="hidden" name="status" value="delivered" />
              <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                Mark delivered
              </button>
            </form>
          ) : null}

          {showAdvanceToAftercare ? (
            <form action={onTransition} data-testid="transition-aftercare-form">
              <input type="hidden" name="status" value="aftercare" />
              <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                Move to aftercare
              </button>
            </form>
          ) : null}

          {!isClosed ? (
            <form
              action={onCloseEngagement}
              data-testid="close-engagement-form"
            >
              <input type="hidden" name="engagementId" value={engagement.id} />
              <button type="submit" className={DESTRUCTIVE_BUTTON_CLASS}>
                Close engagement
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <p
        className="bg-muted/20 text-muted-foreground rounded-md border p-3 text-xs"
        data-testid="close-no-billing-note"
      >
        Closing this engagement records delivery completion only and{' '}
        <strong>creates no Billing records</strong> (no invoices, quotes, or
        billing line items are modified).
      </p>

      {closeReadiness.handoverApproval ? (
        <p className="text-muted-foreground text-xs">
          Handover approval status:{' '}
          <strong>
            {formatApprovalDecision(closeReadiness.handoverApproval.decision)}
          </strong>
        </p>
      ) : null}

      {closeReadiness.blockingReasons.length > 0 ? (
        <div
          className="space-y-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-4"
          data-testid="close-blocking-reasons"
        >
          <h4 className="text-xs font-semibold tracking-wide text-amber-800 uppercase dark:text-amber-200">
            Blocking reasons ({closeReadiness.blockingReasons.length})
          </h4>
          <ul className="space-y-1 text-sm">
            {closeReadiness.blockingReasons.map((reason, index) => (
              <li key={`${reason.code}-${index}`} className="flex gap-2">
                <span className="font-medium">
                  {formatCloseReadinessBlockingCode(reason.code)} (
                  {reason.count}):
                </span>
                <span>{reason.message}</span>
              </li>
            ))}
          </ul>

          {closeReadiness.unacceptedDeliverables.length > 0 ? (
            <div data-testid="close-blockers-deliverables" className="text-xs">
              <strong>Unaccepted deliverables:</strong>
              <ul className="mt-1 list-disc pl-5">
                {closeReadiness.unacceptedDeliverables.map((dlv) => (
                  <li key={dlv.id}>
                    {dlv.name} ({dlv.status})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {closeReadiness.pendingRequests.length > 0 ? (
            <div data-testid="close-blockers-requests" className="text-xs">
              <strong>Pending client requests:</strong>
              <ul className="mt-1 list-disc pl-5">
                {closeReadiness.pendingRequests.map((req) => (
                  <li key={req.id}>
                    CR-{req.number}: {req.subject ?? req.id} (
                    {formatClientRequestClassification(req.classification)})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {closeReadiness.incompleteRequiredHandoverItems.length > 0 ? (
            <div data-testid="close-blockers-handover" className="text-xs">
              <strong>Incomplete required handover items:</strong>
              <ul className="mt-1 list-disc pl-5">
                {closeReadiness.incompleteRequiredHandoverItems.map((item) => (
                  <li key={item.id}>
                    {formatHandoverCategory(item.category)}: {item.title} (
                    {formatHandoverItemStatus(item.status)})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <p
          className="text-sm text-emerald-700 dark:text-emerald-300"
          data-testid="close-readiness-clear"
        >
          {isClosed
            ? 'Engagement is closed with all closure requirements satisfied.'
            : 'All unaccepted deliverable, pending request, and handover checks are clear.'}
        </p>
      )}
    </section>
  )
}
