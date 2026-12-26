import type { ReactNode } from 'react'
import type {
  CustomerProjectSummary,
  CustomerSummaryDto,
  EngagementDto,
} from '@876/projects/customers'
import {
  BILLING_BASES,
  ENGAGEMENT_PROJECT_ROLES,
  ENGAGEMENT_TYPES,
  INITIAL_ENGAGEMENT_STATUSES,
  approvalDecisionBadgeClass,
  changeOrderStatusBadgeClass,
  engagementStatusBadgeClass,
  formatApprovalDecision,
  formatBillingBasis,
  formatChangeOrderStatus,
  formatClientRequestDisposition,
  formatCustomerRole,
  formatEngagementProjectRole,
  formatEngagementStatus,
  formatEngagementType,
  requestDispositionBadgeClass,
} from './constants.js'
import { RecordFormSelect } from '@/features/pickers/record-select'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type FormAction = (formData: FormData) => Promise<void>

export const PRIMARY_BUTTON_CLASS =
  'rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90'

export const SECONDARY_BUTTON_CLASS =
  'rounded border px-2.5 py-1 text-xs font-medium hover:bg-muted'

export const DESTRUCTIVE_BUTTON_CLASS =
  'rounded border px-2 py-1 text-xs text-destructive hover:bg-destructive/10'

export const INPUT_CLASS =
  'rounded border bg-background px-2.5 py-1.5 text-sm text-foreground'

export function EngagementStatusBadge({
  status,
}: {
  status: string
}): ReactNode {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${engagementStatusBadgeClass(status)}`}
    >
      {formatEngagementStatus(status)}
    </span>
  )
}

export function RequestDispositionBadge({
  disposition,
}: {
  disposition: string
}): ReactNode {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${requestDispositionBadgeClass(disposition)}`}
    >
      {formatClientRequestDisposition(disposition)}
    </span>
  )
}

export function ChangeOrderStatusBadge({
  status,
}: {
  status: string
}): ReactNode {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${changeOrderStatusBadgeClass(status)}`}
    >
      {formatChangeOrderStatus(status)}
    </span>
  )
}

export function ApprovalDecisionBadge({
  decision,
}: {
  decision: string
}): ReactNode {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${approvalDecisionBadgeClass(decision)}`}
    >
      {formatApprovalDecision(decision)}
    </span>
  )
}

export function DelegationAuthorizationBadge({
  authorized,
}: {
  authorized: boolean
}): ReactNode {
  return (
    <span
      data-testid="delegation-authorization-badge"
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${
        authorized
          ? 'bg-good-soft text-good-fg'
          : 'bg-destructive/15 text-destructive'
      }`}
    >
      {authorized ? 'Delegation approved' : 'Delegation blocked'}
    </span>
  )
}

export function CustomerLinkRoleBadge({
  role,
  isPrimary,
}: {
  role: string
  isPrimary: boolean
}): ReactNode {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="bg-muted text-foreground inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
        {formatCustomerRole(role)}
      </span>
      {isPrimary && role !== 'primary' ? (
        <span className="bg-data-soft text-data-fg inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
          Primary
        </span>
      ) : null}
    </span>
  )
}

export function ProjectSelectField({
  projects,
  name,
  required,
  emptyOptionLabel = 'None',
  defaultValue = '',
  excluded,
}: {
  projects: readonly CustomerProjectSummary[]
  name: string
  required?: boolean
  emptyOptionLabel?: string
  defaultValue?: string
  /** Records already linked, which a search must not offer. */
  excluded?: readonly string[]
}): ReactNode {
  if (projects.length === 0) {
    return (
      <input
        type="text"
        name={name}
        required={required}
        defaultValue={defaultValue}
        placeholder="Project ID"
        className={INPUT_CLASS}
      />
    )
  }

  return (
    <RecordFormSelect
      kind="project"
      name={name}
      required={required}
      defaultValue={defaultValue}
      excluded={excluded}
      aria-label="Project"
      placeholder={required ? 'Select project…' : emptyOptionLabel}
      clearLabel={required ? undefined : emptyOptionLabel}
      options={projects.map((project) => ({
        value: project.id,
        name: `${project.key} — ${project.name}`,
      }))}
    />
  )
}

export function CustomerSelectField({
  customers,
  name,
  required,
  emptyOptionLabel = 'All customers',
  defaultValue = '',
  excluded,
}: {
  customers: readonly CustomerSummaryDto[]
  name: string
  required?: boolean
  emptyOptionLabel?: string
  defaultValue?: string
  /** Records already linked, which a search must not offer. */
  excluded?: readonly string[]
}): ReactNode {
  if (customers.length === 0) {
    return (
      <input
        type="text"
        name={name}
        required={required}
        defaultValue={defaultValue}
        placeholder="Billing customer ID"
        className={INPUT_CLASS}
      />
    )
  }

  return (
    <RecordFormSelect
      kind="customer"
      name={name}
      required={required}
      defaultValue={defaultValue}
      excluded={excluded}
      aria-label="Customer"
      placeholder={required ? 'Select customer…' : emptyOptionLabel}
      clearLabel={required ? undefined : emptyOptionLabel}
      options={customers.map((customer) => ({
        value: customer.id,
        name: customer.organizationName
          ? `${customer.name} (${customer.organizationName})`
          : customer.name,
      }))}
    />
  )
}

export function EngagementSelectField({
  engagements,
  name,
  required,
  emptyOptionLabel = 'Select engagement…',
  defaultValue = '',
}: {
  engagements: readonly EngagementDto[]
  name: string
  required?: boolean
  emptyOptionLabel?: string
  defaultValue?: string
}): ReactNode {
  if (engagements.length === 0) {
    return (
      <input
        type="text"
        name={name}
        required={required}
        defaultValue={defaultValue}
        placeholder="Engagement ID"
        className={INPUT_CLASS}
      />
    )
  }

  return (
    <select
      name={name}
      required={required}
      defaultValue={defaultValue}
      className={INPUT_CLASS}
    >
      <option value="">{emptyOptionLabel}</option>
      {engagements.map((engagement) => (
        <option key={engagement.id} value={engagement.id}>
          {engagement.key} — {engagement.name}
        </option>
      ))}
    </select>
  )
}

export function CreateEngagementForm({
  action,
  customers = [],
  projects,
  defaultCustomerId,
  defaultOwnerUserId,
  defaultPrimaryContactId = '',
  defaultProjectId = '',
  testId = 'create-engagement-form',
}: {
  action: FormAction
  customers?: readonly CustomerSummaryDto[]
  projects: readonly CustomerProjectSummary[]
  defaultCustomerId?: string
  defaultOwnerUserId: string
  defaultPrimaryContactId?: string
  defaultProjectId?: string
  testId?: string
}): ReactNode {
  return (
    <GuardedForm
      action={action}
      data-testid={testId}
      className="space-y-3 rounded border p-4"
    >
      <h4 className="text-sm font-medium">Create engagement</h4>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {defaultCustomerId ? (
          <input
            type="hidden"
            name="billingCustomerId"
            value={defaultCustomerId}
          />
        ) : (
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Customer
            <CustomerSelectField
              customers={customers}
              name="billingCustomerId"
              required
            />
          </label>
        )}

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Name
          <input
            type="text"
            name="name"
            required
            placeholder="Engagement name"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Type
          <select name="type" defaultValue="build" className={INPUT_CLASS}>
            {ENGAGEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {formatEngagementType(type)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Initial status
          <select name="status" defaultValue="inquiry" className={INPUT_CLASS}>
            {INITIAL_ENGAGEMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {formatEngagementStatus(status)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Owner user ID
          <input
            type="text"
            name="ownerUserId"
            defaultValue={defaultOwnerUserId}
            required
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Primary contact ID
          <input
            type="text"
            name="primaryContactId"
            defaultValue={defaultPrimaryContactId}
            placeholder="Optional contact ID"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Initial project
          <ProjectSelectField
            projects={projects}
            name="projectId"
            emptyOptionLabel="No initial project"
            defaultValue={defaultProjectId}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Project role
          <select
            name="projectRole"
            defaultValue="primary"
            className={INPUT_CLASS}
          >
            {ENGAGEMENT_PROJECT_ROLES.map((role) => (
              <option key={role} value={role}>
                {formatEngagementProjectRole(role)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Billing basis (if proposed)
          <select name="billingBasis" defaultValue="" className={INPUT_CLASS}>
            <option value="">Default</option>
            {BILLING_BASES.map((basis) => (
              <option key={basis} value={basis}>
                {formatBillingBasis(basis)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Currency
          <input
            type="text"
            name="currency"
            maxLength={3}
            placeholder="e.g. USD"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Start date
          <input type="date" name="startsAt" className={INPUT_CLASS} />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Target end date
          <input type="date" name="targetEndAt" className={INPUT_CLASS} />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Warranty end date
          <input type="date" name="warrantyEndsAt" className={INPUT_CLASS} />
        </label>
      </div>

      <label className="text-muted-foreground flex flex-col gap-1 text-xs">
        Coverage notes
        <textarea
          name="coverageNotes"
          rows={2}
          placeholder="Optional scope or support notes"
          className={INPUT_CLASS}
        />
      </label>

      <button type="submit" className={PRIMARY_BUTTON_CLASS}>
        Create engagement
      </button>
    </GuardedForm>
  )
}
