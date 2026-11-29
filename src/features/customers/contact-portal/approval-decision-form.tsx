import type { ReactNode } from 'react'
import type { PortalPendingApproval } from '@876/projects/customers'
import { formatCapability } from '../customers/contact-access-constants.js'

type FormAction = (formData: FormData) => Promise<void>

const APPROVE =
  'rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90'
const OTHER = 'rounded border px-3 py-1.5 text-xs font-medium hover:bg-muted'

/**
 * Decision controls for one pending client approval. The form carries the
 * subject hash the contact was shown; the API refuses it if the item changed.
 * Hidden controls are a convenience only: the API checks the capability.
 */
export function ApprovalDecisionForm({
  approval,
  onDecide,
  approveLabel = 'Approve',
  declineLabel = 'Decline',
  allowConditional = true,
}: {
  approval: PortalPendingApproval | null
  onDecide: FormAction
  approveLabel?: string
  declineLabel?: string
  allowConditional?: boolean
}): ReactNode {
  if (!approval) return null
  if (!approval.canDecide)
    return (
      <p
        className="text-muted-foreground text-xs"
        data-testid="approval-not-allowed"
      >
        Waiting for a decision from someone who can{' '}
        {approval.requiredCapabilities
          .map(formatCapability)
          .join(' and ')
          .toLowerCase()}
        .
      </p>
    )
  return (
    <form action={onDecide} className="space-y-2" data-testid="approval-form">
      <input type="hidden" name="approvalId" value={approval.id} />
      <input type="hidden" name="subjectHash" value={approval.subjectHash} />
      {allowConditional ? (
        <label className="block text-xs">
          <span className="text-muted-foreground">
            Conditions (only for approve with conditions)
          </span>
          <textarea
            name="exceptions"
            rows={2}
            className="bg-background mt-1 w-full rounded border px-2 py-1 text-sm"
          />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="decision"
          value="approved"
          className={APPROVE}
        >
          {approveLabel}
        </button>
        {allowConditional ? (
          <button
            type="submit"
            name="decision"
            value="conditional"
            className={OTHER}
          >
            Approve with conditions
          </button>
        ) : null}
        <button
          type="submit"
          name="decision"
          value="rejected"
          className={OTHER}
        >
          {declineLabel}
        </button>
      </div>
    </form>
  )
}
