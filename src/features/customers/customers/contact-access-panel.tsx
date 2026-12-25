import type { ReactNode } from 'react'
import type { ContactAccessDto } from '@876/projects/customers'
import {
  CAPABILITY_OPTIONS,
  contactAccessState,
  formatCapabilities,
} from './contact-access-constants.js'
import {
  DESTRUCTIVE_BUTTON_CLASS,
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

export type ContactAccessScope = {
  scopeType: 'engagement' | 'project'
  scopeId: string
  label: string
}

export type ContactAccessPanelProps = {
  billingCustomerId: string
  access: readonly ContactAccessDto[]
  scopes: readonly ContactAccessScope[]
  /** Billing contacts already known on the page (for example the primary contact). */
  contacts: readonly { id: string; name: string }[]
  /** Unix seconds; passed in so the panel stays deterministic. */
  nowSeconds: number
  canEdit?: boolean
  onInvite: FormAction
  onUpdate: FormAction
  onRevoke: FormAction
  onSendLink: FormAction
}

function CapabilityBoxes({
  selected,
}: {
  selected: readonly string[]
}): ReactNode {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {CAPABILITY_OPTIONS.map((option) => (
        <label
          key={option.key}
          className="flex items-center gap-1 text-xs"
          title={option.help}
        >
          <input
            type="checkbox"
            name="capabilities"
            value={option.key}
            defaultChecked={selected.includes(option.key)}
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}

const STATE_LABEL = {
  active: 'Active',
  expired: 'Expired',
  revoked: 'Revoked',
} as const

/**
 * Client access panel (Customers): invite a Billing contact to an engagement or
 * project, change what they may do, resend their sign-in link, or revoke them.
 * Presentational: the server enforces every rule, this only collects input.
 */
export function ContactAccessPanel({
  billingCustomerId,
  access,
  scopes,
  contacts,
  nowSeconds,
  canEdit = true,
  onInvite,
  onUpdate,
  onRevoke,
  onSendLink,
}: ContactAccessPanelProps): ReactNode {
  const scopeLabel = (row: ContactAccessDto) =>
    scopes.find(
      (scope) =>
        scope.scopeType === row.scopeType && scope.scopeId === row.scopeId
    )?.label ?? `${row.scopeType} ${row.scopeId}`
  const contactName = (id: string) =>
    contacts.find((contact) => contact.id === id)?.name ?? id

  return (
    <section
      className="space-y-3"
      aria-labelledby="contact-access-heading"
      data-testid="contact-access-panel"
    >
      <div>
        <h3 id="contact-access-heading" className="text-base font-medium">
          Client access
        </h3>
        <p className="text-muted-foreground text-xs">
          Billing contacts who can sign in to the client portal. Each person
          sees only what you allow here; nothing is inferred from their email
          address or company.
        </p>
      </div>

      {access.length === 0 ? (
        <p
          className="text-muted-foreground text-sm"
          data-testid="contact-access-empty"
        >
          No contacts have been given access.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <Table data-testid="contact-access-table">
            <TableHeader>
              <TableRow>
                <TableHead>Contact</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead>Can do</TableHead>
                <TableHead>Status</TableHead>
                {canEdit ? (
                  <TableHead className="text-right">Actions</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {access.map((row) => {
                const state = contactAccessState(row, nowSeconds)
                return (
                  <TableRow
                    key={row.id}
                    data-testid={`contact-access-row-${row.id}`}
                  >
                    <TableCell className="font-medium whitespace-normal">
                      {contactName(row.contactId)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {scopeLabel(row)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {canEdit && state === 'active' ? (
                        <form
                          action={onUpdate}
                          className="space-y-1"
                          data-testid={`contact-access-update-${row.id}`}
                        >
                          <input type="hidden" name="accessId" value={row.id} />
                          <CapabilityBoxes selected={row.capabilities} />
                          <button
                            type="submit"
                            className={SECONDARY_BUTTON_CLASS}
                          >
                            Save changes
                          </button>
                        </form>
                      ) : (
                        formatCapabilities(row.capabilities)
                      )}
                    </TableCell>
                    <TableCell
                      className="text-xs whitespace-normal"
                      data-testid={`contact-access-state-${row.id}`}
                    >
                      {STATE_LABEL[state]}
                    </TableCell>
                    {canEdit ? (
                      <TableCell className="text-right whitespace-normal">
                        {state === 'active' ? (
                          <div className="flex justify-end gap-2">
                            <form action={onSendLink}>
                              <input
                                type="hidden"
                                name="accessId"
                                value={row.id}
                              />
                              <button
                                type="submit"
                                className={SECONDARY_BUTTON_CLASS}
                              >
                                Send link
                              </button>
                            </form>
                            <form action={onRevoke}>
                              <input
                                type="hidden"
                                name="accessId"
                                value={row.id}
                              />
                              <button
                                type="submit"
                                className={DESTRUCTIVE_BUTTON_CLASS}
                              >
                                Revoke
                              </button>
                            </form>
                          </div>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {!canEdit ? null : scopes.length === 0 ? (
        <p
          className="text-muted-foreground text-sm"
          data-testid="contact-access-no-scopes"
        >
          Create an engagement or link a project before inviting contacts.
        </p>
      ) : (
        <GuardedForm
          action={onInvite}
          className="space-y-3 rounded border p-4"
          data-testid="contact-access-invite-form"
        >
          <input
            type="hidden"
            name="billingCustomerId"
            value={billingCustomerId}
          />
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground block">
                Billing contact
              </span>
              <input
                name="contactId"
                list="contact-access-contacts"
                required
                className={INPUT_CLASS}
                placeholder="Contact id"
              />
              <datalist id="contact-access-contacts">
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.name}
                  </option>
                ))}
              </datalist>
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground block">Access to</span>
              <select name="scope" className={INPUT_CLASS} required>
                {scopes.map((scope) => (
                  <option
                    key={`${scope.scopeType}:${scope.scopeId}`}
                    value={`${scope.scopeType}:${scope.scopeId}`}
                  >
                    {scope.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <CapabilityBoxes selected={['view']} />
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Invite and send link
          </button>
        </GuardedForm>
      )}
    </section>
  )
}
