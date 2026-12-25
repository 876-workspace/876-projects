import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import type {
  EngagementDto,
  RenewalReminderDraft,
} from '@876/projects/customers'
import {
  customerDetailHref,
  engagementDetailHref,
  renewalsHref,
} from '../data/hrefs.js'
import { formatRenewalKind, formatUnixDay, formatWarrantyStatus, resolveWarrantyStatus, warrantyStatusBadgeClass } from './constants.js'
import { SECONDARY_BUTTON_CLASS } from './shared.js'

export type WarrantyRenewalsViewProps = {
  renewals: readonly RenewalReminderDraft[]
  engagement: EngagementDto
}

function RenewalDraftCard({
  draft,
}: {
  draft: RenewalReminderDraft
}): ReactNode {
  return (
    <article
      className="bg-background space-y-2 rounded-md border p-4"
      data-testid={`renewal-draft-${draft.id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="bg-warn-soft text-warn-fg rounded-full px-2.5 py-0.5 text-xs font-medium"
            data-testid="renewal-draft-only-badge"
          >
            Draft only — no automatic sends
          </span>
          <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs">
            {formatRenewalKind(draft.kind)}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              draft.isExpired
                ? 'bg-destructive/15 text-destructive'
                : 'bg-data-soft text-data-fg'
            }`}
          >
            {draft.isExpired ? 'Expired' : `${draft.daysRemaining}d remaining`}
          </span>
        </div>

        <span className="text-muted-foreground text-xs">
          Due {formatUnixDay(draft.dueAt)} · Human review required
        </span>
      </div>

      <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>
          Customer:{' '}
          <a
            href={customerDetailHref(draft.billingCustomerId)}
            className="text-primary hover:underline"
          >
            {recordDisplayName(draft.customerName, 'Customer unavailable', draft.billingCustomerId)}
          </a>
        </span>
        {draft.engagementId ? (
          <span>
            Engagement:{' '}
            <a
              href={engagementDetailHref(draft.engagementId)}
              className="text-primary hover:underline"
            >
              {recordDisplayName(draft.engagementKey, 'Linked engagement', draft.engagementId)}
              {draft.engagementName ? ` — ${draft.engagementName}` : ''}
            </a>
          </span>
        ) : null}
        {draft.agreementNumber !== null || draft.agreementTitle ? (
          <span>
            Agreement:{' '}
            {draft.agreementNumber !== null
              ? `AGR-${draft.agreementNumber}`
              : draft.agreementId}
            {draft.agreementTitle ? ` — ${draft.agreementTitle}` : ''}
          </span>
        ) : null}
      </div>

      <div className="bg-muted/20 space-y-1 rounded border p-3 text-xs">
        <p>
          <strong>To:</strong> {draft.recipientName ?? 'Client contact'}{' '}
          {draft.recipientEmail
            ? `<${draft.recipientEmail}>`
            : draft.recipientUnavailable
              ? '(Billing could not be reached, recipient unknown)'
              : '(No recipient email on file)'}
        </p>
        <p>
          <strong>Subject:</strong> {draft.subject}
        </p>
        <pre className="text-muted-foreground mt-2 font-sans text-xs whitespace-pre-wrap">
          {draft.body}
        </pre>
      </div>
    </article>
  )
}

export function WarrantyRenewalsView({
  renewals,
  engagement,
}: WarrantyRenewalsViewProps): ReactNode {
  const warrantyStatus = resolveWarrantyStatus(engagement.warrantyEndsAt)

  return (
    <section
      className="bg-card space-y-4 rounded-lg border p-5"
      data-testid="engagement-warranty-renewals-view"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            Warranty & renewal reminders
          </h3>
          <p className="text-muted-foreground text-xs">
            Warranty status and draft reminder previews. Draft only — no
            automatic sends.
          </p>
        </div>
        <a href={renewalsHref()} className={SECONDARY_BUTTON_CLASS}>
          All renewals
        </a>
      </div>

              <div
          className="bg-muted/20 grid gap-3 rounded-md border p-4 sm:grid-cols-3"
          data-testid="warranty-status-card"
        >
          <div>
            <p className="text-muted-foreground text-xs">Warranty status</p>
            <span
              className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${warrantyStatusBadgeClass(warrantyStatus)}`}
              data-testid="warranty-status-badge"
            >
              {formatWarrantyStatus(warrantyStatus)}
            </span>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Warranty window</p>
            <p className="text-sm font-medium">
              {engagement.warrantyEndsAt !== null
                ? `Ends ${formatUnixDay(engagement.warrantyEndsAt)}`
                : 'Not set'}
            </p>
            <p className="text-muted-foreground text-xs">
              Completed: {formatUnixDay(engagement.completedAt)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Coverage notes</p>
            <p className="text-sm">
              {engagement.coverageNotes ?? 'No coverage notes recorded.'}
            </p>
          </div>
        </div>

      {renewals.length === 0 ? (
        <p
          className="text-muted-foreground text-sm"
          data-testid="renewals-empty-state"
        >
          No approaching agreement or warranty renewal draft reminders in this
          window.
        </p>
      ) : (
        <div className="space-y-3" data-testid="renewals-drafts-list">
          {renewals.map((draft) => (
            <RenewalDraftCard key={draft.id} draft={draft} />
          ))}
        </div>
      )}
    </section>
  )
}
