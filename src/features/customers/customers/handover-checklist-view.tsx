import type { ReactNode } from 'react'
import type {
  HandoverChecklistItem,
  HandoverChecklistResponse,
} from '@876/projects/customers'
import {
  APPROVAL_TERMINAL_DECISIONS,
  HANDOVER_CATEGORIES,
  HANDOVER_ITEM_STATUSES,
  INTERNAL_APPROVAL_METHODS,
  formatApprovalDecision,
  formatApprovalMethod,
  formatHandoverCategory,
  formatHandoverItemStatus,
  formatUnixDay,
  handoverItemStatusBadgeClass,
} from './constants.js'
import {
  ApprovalDecisionBadge,
  DESTRUCTIVE_BUTTON_CLASS,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type HandoverChecklistViewProps = {
  checklist: HandoverChecklistResponse
  onInitialize: FormAction
  onCreateItem: FormAction
  onUpdateItem: FormAction
  onDeleteItem: FormAction
  onRequestApproval: FormAction
  onDecideApproval: FormAction
}

function safeExternalHttpUrl(url: string | null): string | null {
  if (!url) return null
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null
}

function HandoverItemRow({
  item,
  onUpdateItem,
  onDeleteItem,
}: {
  item: HandoverChecklistItem
  onUpdateItem: FormAction
  onDeleteItem: FormAction
}): ReactNode {
  const safeDocUrl = safeExternalHttpUrl(item.documentationUrl)
  const isCredentials = item.category === 'credentials'

  return (
    <div
      className="bg-background space-y-3 rounded-md border p-3"
      data-testid={`handover-item-${item.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{item.title}</span>
            <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs">
              {formatHandoverCategory(item.category)}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${handoverItemStatusBadgeClass(item.status)}`}
              data-testid={`handover-status-${item.id}`}
            >
              {formatHandoverItemStatus(item.status)}
            </span>
            <span className="text-muted-foreground text-xs">
              {item.required ? 'Required' : 'Optional'}
            </span>
          </div>

          {isCredentials ? (
            <p className="text-muted-foreground text-xs">
              Vault pointer only (never store raw secrets or passwords):{' '}
              <code className="bg-muted text-foreground rounded px-1 py-0.5">
                {item.vaultPointer ?? 'Missing vault pointer'}
              </code>
            </p>
          ) : null}

          {!isCredentials && safeDocUrl ? (
            <p className="text-muted-foreground text-xs">
              Docs:{' '}
              <a
                href={safeDocUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-primary hover:underline"
              >
                {safeDocUrl}
              </a>
            </p>
          ) : null}

          {!isCredentials && (item.projectsDocId || item.storageFileId) ? (
            <p className="text-muted-foreground text-xs">
              {item.projectsDocId ? `Doc ID: ${item.projectsDocId}` : ''}
              {item.projectsDocId && item.storageFileId ? ' · ' : ''}
              {item.storageFileId ? `File ID: ${item.storageFileId}` : ''}
            </p>
          ) : null}

          {item.notes ? (
            <p className="text-muted-foreground text-xs">{item.notes}</p>
          ) : null}

          {item.completedAt !== null ? (
            <p className="text-muted-foreground text-xs">
              Completed {formatUnixDay(item.completedAt)}
            </p>
          ) : null}
        </div>

        <form
          action={onDeleteItem}
          data-testid={`handover-delete-item-${item.id}`}
        >
          <input type="hidden" name="itemId" value={item.id} />
          <button type="submit" className={DESTRUCTIVE_BUTTON_CLASS}>
            Delete
          </button>
        </form>
      </div>

      <GuardedForm
        action={onUpdateItem}
        data-testid={`handover-update-item-${item.id}`}
        className="grid gap-2 border-t pt-2 sm:grid-cols-4"
      >
        <input type="hidden" name="itemId" value={item.id} />
        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Status
          <select
            name="status"
            defaultValue={item.status}
            className={INPUT_CLASS}
          >
            {HANDOVER_ITEM_STATUSES.map((status) => (
              <option key={status} value={status}>
                {formatHandoverItemStatus(status)}
              </option>
            ))}
          </select>
        </label>

        {isCredentials ? (
          <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-2">
            Vault pointer (credentials)
            <input
              name="vaultPointer"
              defaultValue={item.vaultPointer ?? ''}
              placeholder="vault://1password/client/item"
              className={INPUT_CLASS}
            />
          </label>
        ) : (
          <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-2">
            Documentation URL
            <input
              name="documentationUrl"
              defaultValue={item.documentationUrl ?? ''}
              placeholder="https://docs.example.com/handover"
              className={INPUT_CLASS}
            />
          </label>
        )}

        <div className="flex items-end justify-between gap-2">
          <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              name="required"
              defaultChecked={item.required}
            />
            Required
          </label>
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            Save
          </button>
        </div>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-4">
          Notes (never paste passwords, tokens, or keys)
          <input
            name="notes"
            defaultValue={item.notes ?? ''}
            placeholder="Transfer notes or non-secret instructions"
            className={INPUT_CLASS}
          />
        </label>
      </GuardedForm>
    </div>
  )
}

export function HandoverChecklistView({
  checklist,
  onInitialize,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onRequestApproval,
  onDecideApproval,
}: HandoverChecklistViewProps): ReactNode {
  const { summary, items, handoverApproval, handoverHash, engagementId } =
    checklist
  const itemsByCategory = new Map<string, HandoverChecklistItem[]>()
  for (const category of HANDOVER_CATEGORIES) {
    itemsByCategory.set(category, [])
  }
  for (const item of items) {
    const existing = itemsByCategory.get(item.category) ?? []
    existing.push(item)
    itemsByCategory.set(item.category, existing)
  }

  const approvalStale =
    handoverApproval !== null &&
    handoverApproval.subjectHash !== null &&
    handoverApproval.subjectHash !== handoverHash

  return (
    <section
      className="bg-card space-y-4 rounded-lg border p-5"
      data-testid="handover-checklist-view"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Handover checklist</h3>
          <p className="text-muted-foreground text-xs">
            {summary.completed} completed · {summary.pending} pending ·{' '}
            {summary.notApplicable} N/A · {summary.requiredIncomplete} required
            incomplete ({summary.total} total)
          </p>
        </div>

        <form action={onInitialize} data-testid="handover-initialize-form">
          <input type="hidden" name="engagementId" value={engagementId} />
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            Initialize default checklist
          </button>
        </form>
      </div>

      <div
        className="border-warn-line bg-warn-soft rounded-md border p-3 text-xs"
        data-testid="handover-vault-pointer-policy"
      >
        <strong>D19 security policy:</strong> Credential handover items accept{' '}
        <code>vault://vault-name/path</code> vault pointers ONLY — never raw
        secrets, passwords, API tokens, private keys, or uploaded credential
        files.
      </div>

      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No handover checklist items yet. Initialize the default 8-category
          checklist or add items manually below.
        </p>
      ) : (
        <div className="space-y-4" data-testid="handover-categories-list">
          {HANDOVER_CATEGORIES.map((category) => {
            const categoryItems = itemsByCategory.get(category) ?? []
            if (categoryItems.length === 0) return null
            return (
              <div
                key={category}
                className="space-y-2"
                data-testid={`handover-category-${category}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                    {formatHandoverCategory(category)} ({categoryItems.length})
                  </h4>
                  {category === 'credentials' ? (
                    <span className="text-warn-fg text-xs">
                      Vault pointers only — never raw secrets/passwords
                    </span>
                  ) : null}
                </div>
                <div className="space-y-2">
                  {categoryItems.map((item) => (
                    <HandoverItemRow
                      key={item.id}
                      item={item}
                      onUpdateItem={onUpdateItem}
                      onDeleteItem={onDeleteItem}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <GuardedForm
        action={onCreateItem}
        data-testid="handover-create-item-form"
        className="bg-muted/20 grid gap-3 rounded-md border p-4 sm:grid-cols-2"
      >
        <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase sm:col-span-2">
          Add handover checklist item
        </h4>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Category
          <select
            name="category"
            defaultValue="repo_transfer"
            className={INPUT_CLASS}
          >
            {HANDOVER_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {formatHandoverCategory(category)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Title
          <input
            name="title"
            required
            placeholder="Transfer production Git repository ownership"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Vault pointer (credentials category ONLY)
          <input
            name="vaultPointer"
            placeholder="vault://1password/acme/prod-env"
            className={INPUT_CLASS}
          />
          <span className="text-muted-foreground text-[11px]">
            Required for credentials; leave empty for non-credential items.
          </span>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Documentation URL (non-credentials only)
          <input
            name="documentationUrl"
            placeholder="https://docs.example.com/runbook"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Projects document ID (optional, non-credentials)
          <input
            name="projectsDocId"
            placeholder="doc_123"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Storage file ID (optional, non-credentials)
          <input
            name="storageFileId"
            placeholder="file_123"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-2">
          Notes (never enter raw secrets, passwords, or private keys)
          <input
            name="notes"
            placeholder="Recipient org, verification step, or runbook summary"
            className={INPUT_CLASS}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
          <label className="text-muted-foreground flex items-center gap-2 text-xs">
            <input type="checkbox" name="required" defaultChecked />
            Required for engagement close
          </label>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Add handover item
          </button>
        </div>
      </GuardedForm>

      <div
        className="bg-muted/20 space-y-3 rounded-md border p-4"
        data-testid="handover-approval-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Handover approval (D08)
            </h4>
            <p className="text-muted-foreground text-xs">
              Checklist hash: <code>{handoverHash}</code>
            </p>
          </div>
          {handoverApproval ? (
            <ApprovalDecisionBadge decision={handoverApproval.decision} />
          ) : (
            <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs">
              Not requested
            </span>
          )}
        </div>

        {approvalStale ? (
          <p className="text-warn-fg text-xs">
            The handover checklist changed after approval hash{' '}
            <code>{handoverApproval.subjectHash}</code>. Request a fresh
            approval for the current state.
          </p>
        ) : null}

        {handoverApproval && handoverApproval.decision !== 'pending' ? (
          <div className="text-muted-foreground text-xs">
            Decision: {formatApprovalDecision(handoverApproval.decision)}
            {handoverApproval.method
              ? ` via ${formatApprovalMethod(handoverApproval.method)}`
              : ''}
            {handoverApproval.decidedAt !== null
              ? ` on ${formatUnixDay(handoverApproval.decidedAt)}`
              : ''}
            {handoverApproval.exceptions
              ? ` · Exceptions: ${handoverApproval.exceptions}`
              : ''}
          </div>
        ) : null}

        {handoverApproval && handoverApproval.decision === 'pending' ? (
          <GuardedForm
            action={onDecideApproval}
            data-testid="handover-decide-approval-form"
            className="grid gap-2 border-t pt-3 sm:grid-cols-4"
          >
            <input
              type="hidden"
              name="approvalId"
              value={handoverApproval.id}
            />
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Decision
              <select
                name="decision"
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
              Evidence file ID (optional)
              <input
                name="evidenceFileId"
                placeholder="file_123"
                className={INPUT_CLASS}
              />
            </label>

            <div className="flex items-end">
              <button type="submit" className={PRIMARY_BUTTON_CLASS}>
                Record handover decision
              </button>
            </div>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-4">
              Conditional exceptions (required when Conditional)
              <input
                name="exceptions"
                placeholder="Document any conditional handover exceptions"
                className={INPUT_CLASS}
              />
            </label>
          </GuardedForm>
        ) : null}

        <GuardedForm
          action={onRequestApproval}
          data-testid="handover-request-approval-form"
          className="flex flex-wrap items-end gap-2 border-t pt-3"
        >
          <input type="hidden" name="engagementId" value={engagementId} />
          <input type="hidden" name="handoverHash" value={handoverHash} />
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Approval kind
            <select name="kind" defaultValue="internal" className={INPUT_CLASS}>
              <option value="internal">Internal</option>
              <option value="client">Client</option>
            </select>
          </label>
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Approver contact ID (optional)
            <input
              name="approverContactId"
              placeholder="con_123"
              className={INPUT_CLASS}
            />
          </label>
          <button
            type="submit"
            disabled={items.length === 0}
            className={SECONDARY_BUTTON_CLASS}
          >
            Request handover approval
          </button>
        </GuardedForm>
      </div>
    </section>
  )
}
