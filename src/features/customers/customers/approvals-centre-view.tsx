import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type { ApprovalDto, EngagementDto } from '@876/projects/customers'
import {
  approvalsCentreHref,
  changeOrderDetailHref,
  engagementDetailHref,
} from '../data/hrefs.js'
import {
  APPROVAL_DECISIONS,
  APPROVAL_KINDS,
  APPROVAL_SUBJECT_TYPES,
  APPROVAL_TERMINAL_DECISIONS,
  INTERNAL_APPROVAL_METHODS,
  PHASE03_APPROVAL_SUBJECT_TYPES,
  formatApprovalDecision,
  formatApprovalKind,
  formatApprovalMethod,
  formatApprovalSubjectType,
  formatUnixDay,
} from './constants.js'
import {
  ApprovalDecisionBadge,
  CustomersSubnav,
  EngagementSelectField,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'

export type ApprovalsCentreViewProps = {
  approvals: readonly ApprovalDto[]
  engagements: readonly EngagementDto[]
  filters?: {
    decision?: string
    subjectType?: string
    kind?: string
    engagementId?: string
  }
  onCreateApproval?: FormAction
  onDecideApproval: FormAction
}

function subjectHref(approval: ApprovalDto): string | null {
  if (approval.subjectType === 'change_order') {
    return changeOrderDetailHref(approval.subjectId)
  }
  if (approval.subjectType === 'scope_baseline' && approval.engagementId) {
    return engagementDetailHref(approval.engagementId)
  }
  return null
}

export function ApprovalsCentreView({
  approvals,
  engagements,
  filters = {},
  onCreateApproval,
  onDecideApproval,
}: ApprovalsCentreViewProps): ReactNode {
  const hasFilters = Boolean(
    filters.decision ||
    filters.subjectType ||
    filters.kind ||
    filters.engagementId
  )
  const engagementById = new Map(engagements.map((e) => [e.id, e]))
  const pendingApprovals = approvals.filter((a) => a.decision === 'pending')
  const decidedApprovals = approvals.filter((a) => a.decision !== 'pending')

  return (
    <div className="space-y-6" data-testid="approvals-centre-view">
      <CustomersSubnav active="approvals" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle>Approval Centre</PageTitle>
          <p className="text-muted-foreground text-xs">
            D08 single approval log. Pre-Phase 05 decisions are recorded by
            internal users via upload, email, or in-person verification (never
            portal self-approval).
          </p>
        </div>
        <span className="text-muted-foreground text-xs">
          {pendingApprovals.length} pending · {decidedApprovals.length} decided
        </span>
      </div>

      <form
        method="get"
        action={approvalsCentreHref()}
        data-testid="approvals-filter-form"
        className="flex flex-wrap items-end gap-2"
      >
        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Decision
          <select
            name="decision"
            defaultValue={filters.decision ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All decisions</option>
            {APPROVAL_DECISIONS.map((decision) => (
              <option key={decision} value={decision}>
                {formatApprovalDecision(decision)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Subject type
          <select
            name="subjectType"
            defaultValue={filters.subjectType ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All types</option>
            {APPROVAL_SUBJECT_TYPES.map((subjectType) => (
              <option key={subjectType} value={subjectType}>
                {formatApprovalSubjectType(subjectType)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Kind
          <select
            name="kind"
            defaultValue={filters.kind ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All kinds</option>
            {APPROVAL_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {formatApprovalKind(kind)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Engagement
          <EngagementSelectField
            engagements={engagements}
            name="engagementId"
            emptyOptionLabel="All engagements"
            defaultValue={filters.engagementId ?? ''}
          />
        </label>

        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          Filter
        </button>

        {hasFilters ? (
          <a href={approvalsCentreHref()} className={SECONDARY_BUTTON_CLASS}>
            Clear
          </a>
        ) : null}
      </form>

      <section
        className="space-y-3"
        aria-labelledby="pending-approvals-heading"
        data-testid="pending-approvals-section"
      >
        <h3 id="pending-approvals-heading" className="text-base font-medium">
          Pending approvals ({pendingApprovals.length})
        </h3>

        {pendingApprovals.length === 0 ? (
          <p
            className="text-muted-foreground rounded border p-4 text-sm"
            data-testid="pending-approvals-empty"
          >
            No pending approvals.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingApprovals.map((approval) => {
              const link = subjectHref(approval)
              const engagement = approval.engagementId
                ? engagementById.get(approval.engagementId)
                : undefined
              return (
                <div
                  key={approval.id}
                  data-testid={`pending-approval-${approval.id}`}
                  className="space-y-3 rounded border p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <span>
                          {formatApprovalSubjectType(approval.subjectType)}:{' '}
                          {link ? (
                            <a
                              href={link}
                              className="text-primary hover:underline"
                            >
                              {approval.subjectId}
                            </a>
                          ) : (
                            approval.subjectId
                          )}
                        </span>
                        <span className="bg-muted rounded px-2 py-0.5 text-xs font-medium">
                          {formatApprovalKind(approval.kind)}
                        </span>
                        <ApprovalDecisionBadge decision={approval.decision} />
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {approval.engagementId ? (
                          <span>
                            Engagement:{' '}
                            <a
                              href={engagementDetailHref(approval.engagementId)}
                              className="text-primary hover:underline"
                            >
                              {engagement
                                ? `${engagement.key} — ${engagement.name}`
                                : approval.engagementId}
                            </a>{' '}
                            ·{' '}
                          </span>
                        ) : null}
                        Requested by {approval.requestedByUserId} on{' '}
                        {formatUnixDay(approval.requestedAt)}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        Subject hash:{' '}
                        <code
                          data-testid={`approval-subject-hash-${approval.id}`}
                          className="text-foreground break-all"
                        >
                          {approval.subjectHash}
                        </code>
                      </div>
                    </div>
                  </div>

                  <form
                    action={onDecideApproval}
                    data-testid={`decide-approval-form-${approval.id}`}
                    className="grid gap-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-5"
                  >
                    <input
                      type="hidden"
                      name="approvalId"
                      value={approval.id}
                    />

                    <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                      Decision
                      <select
                        name="decision"
                        required
                        defaultValue="approved"
                        className={INPUT_CLASS}
                      >
                        {APPROVAL_TERMINAL_DECISIONS.map((decision) => (
                          <option key={decision} value={decision}>
                            {formatApprovalDecision(decision)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                      Verification method
                      <select
                        name="method"
                        required
                        defaultValue="upload"
                        className={INPUT_CLASS}
                      >
                        {INTERNAL_APPROVAL_METHODS.map((method) => (
                          <option key={method} value={method}>
                            {formatApprovalMethod(method)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                      Exceptions (required if conditional)
                      <input
                        type="text"
                        name="exceptions"
                        placeholder="Conditions / carve-outs"
                        className={INPUT_CLASS}
                      />
                    </label>

                    <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                      Evidence file ID (optional)
                      <input
                        type="text"
                        name="evidenceFileId"
                        placeholder="fil_..."
                        className={INPUT_CLASS}
                      />
                    </label>

                    <div className="flex flex-col justify-end gap-1">
                      <input
                        type="text"
                        name="approverContactId"
                        aria-label="Approver contact ID"
                        defaultValue={approval.approverContactId ?? ''}
                        placeholder="Contact ID (optional)"
                        className={INPUT_CLASS}
                      />
                      <button type="submit" className={PRIMARY_BUTTON_CLASS}>
                        Record decision
                      </button>
                    </div>
                  </form>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section
        className="space-y-3"
        aria-labelledby="decided-approvals-heading"
        data-testid="decided-approvals-section"
      >
        <h3 id="decided-approvals-heading" className="text-base font-medium">
          Decided approvals ({decidedApprovals.length})
        </h3>

        {decidedApprovals.length === 0 ? (
          <p
            className="text-muted-foreground rounded border p-4 text-sm"
            data-testid="decided-approvals-empty"
          >
            No decided approvals yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <table
              className="w-full text-left text-sm"
              data-testid="decided-approvals-table"
            >
              <thead>
                <tr className="text-muted-foreground border-b text-xs">
                  <th className="px-3 py-2 font-medium">Subject</th>
                  <th className="px-3 py-2 font-medium">Kind</th>
                  <th className="px-3 py-2 font-medium">Decision</th>
                  <th className="px-3 py-2 font-medium">Method</th>
                  <th className="px-3 py-2 font-medium">Subject hash</th>
                  <th className="px-3 py-2 font-medium">Exceptions</th>
                  <th className="px-3 py-2 font-medium">Approver</th>
                  <th className="px-3 py-2 font-medium">Decided</th>
                </tr>
              </thead>
              <tbody>
                {decidedApprovals.map((approval) => {
                  const link = subjectHref(approval)
                  return (
                    <tr key={approval.id} className="border-b last:border-b-0">
                      <td className="px-3 py-2 text-xs">
                        <div className="font-medium">
                          {formatApprovalSubjectType(approval.subjectType)}
                        </div>
                        {link ? (
                          <a
                            href={link}
                            className="text-primary hover:underline"
                          >
                            {approval.subjectId}
                          </a>
                        ) : (
                          <span>{approval.subjectId}</span>
                        )}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {formatApprovalKind(approval.kind)}
                      </td>
                      <td className="px-3 py-2">
                        <ApprovalDecisionBadge decision={approval.decision} />
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {approval.method
                          ? formatApprovalMethod(approval.method)
                          : '—'}
                        {approval.evidenceFileId
                          ? ` (${approval.evidenceFileId})`
                          : ''}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        <code
                          data-testid={`approval-subject-hash-${approval.id}`}
                          className="break-all"
                        >
                          {approval.subjectHash}
                        </code>
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {approval.exceptions ?? '—'}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {approval.approverUserId ?? '—'}
                        {approval.approverContactId
                          ? ` / ${approval.approverContactId}`
                          : ''}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {formatUnixDay(approval.decidedAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {onCreateApproval ? (
        <form
          action={onCreateApproval}
          data-testid="create-approval-form"
          className="flex flex-wrap items-end gap-2 rounded border p-4"
        >
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Subject type
            <select
              name="subjectType"
              defaultValue="scope_baseline"
              className={INPUT_CLASS}
            >
              {PHASE03_APPROVAL_SUBJECT_TYPES.map((subjectType) => (
                <option key={subjectType} value={subjectType}>
                  {formatApprovalSubjectType(subjectType)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Subject ID
            <input
              type="text"
              name="subjectId"
              required
              placeholder="sbl_... or co_..."
              className={INPUT_CLASS}
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Kind
            <select name="kind" defaultValue="internal" className={INPUT_CLASS}>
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
        </form>
      ) : null}
    </div>
  )
}
