import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import type {
  CustomerProjectLinkDto,
  CustomerSummaryDto,
  EngagementDto,
} from '@876/projects/customers'
import {
  customerDetailHref,
  customersOrgHref,
  engagementDetailHref,
} from '../data/hrefs.js'
import {
  CUSTOMER_LINK_ROLES,
  ENGAGEMENT_PROJECT_ROLES,
  formatContactName,
  formatCustomerRole,
  formatEngagementProjectRole,
  formatEngagementType,
  formatUnixDay,
} from './constants.js'
import {
  CustomerLinkRoleBadge,
  CustomerSelectField,
  DESTRUCTIVE_BUTTON_CLASS,
  EngagementSelectField,
  EngagementStatusBadge,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'

export type ProjectClientTabProps = {
  projectId: string
  links: readonly CustomerProjectLinkDto[]
  engagements: readonly EngagementDto[]
  availableCustomers: readonly CustomerSummaryDto[]
  availableEngagements: readonly EngagementDto[]
  onLinkCustomer: FormAction
  onUpdateCustomerLink: FormAction
  onUnlinkCustomerLink: FormAction
  onLinkEngagement: FormAction
  onUnlinkEngagement: FormAction
}

export function ProjectClientTab({
  projectId,
  links,
  engagements,
  availableCustomers,
  availableEngagements,
  onLinkCustomer,
  onUpdateCustomerLink,
  onUnlinkCustomerLink,
  onLinkEngagement,
  onUnlinkEngagement,
}: ProjectClientTabProps): ReactNode {
  const linkedCustomerIds = new Set(links.map((l) => l.billingCustomerId))
  const unlinkedCustomers = availableCustomers.filter(
    (c) => !linkedCustomerIds.has(c.id)
  )
  const linkedEngagementIds = new Set(engagements.map((e) => e.id))
  const unlinkedEngagements = availableEngagements.filter(
    (e) => !linkedEngagementIds.has(e.id)
  )

  return (
    <div className="space-y-8" data-testid="project-client-tab">
      <section
        className="space-y-3"
        aria-labelledby="project-customers-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="project-customers-heading" className="text-base font-medium">
            Linked customers ({links.length})
          </h3>
          <a
            href={customersOrgHref()}
            className="text-primary text-xs hover:underline"
          >
            Browse organization customers
          </a>
        </div>

        {links.length === 0 ? (
          <p
            className="text-muted-foreground text-sm"
            data-testid="project-customers-empty"
          >
            No customers linked to this project yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <table
              className="w-full text-left text-sm"
              data-testid="project-customers-table"
            >
              <thead>
                <tr className="text-muted-foreground border-b text-xs">
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium">Primary contact</th>
                  <th className="px-3 py-2 font-medium">Role</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {links.map((link) => (
                  <tr key={link.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2">
                      <a
                        href={customerDetailHref(link.billingCustomerId)}
                        className="text-primary font-medium hover:underline"
                      >
                        {recordDisplayName(link.customer?.name, 'Customer unavailable', link.billingCustomerId)}
                      </a>
                      {link.customer?.organizationName &&
                      link.customer.organizationName !== link.customer.name ? (
                        <div className="text-muted-foreground text-xs">
                          {link.customer.organizationName}
                        </div>
                      ) : null}
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      <div>
                        {formatContactName(link.customer?.primaryContact)}
                      </div>
                      <div>
                        {link.customer?.primaryContact?.email ??
                          link.customer?.email ??
                          '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <CustomerLinkRoleBadge
                        role={link.role}
                        isPrimary={link.isPrimary}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <form
                          action={onUpdateCustomerLink}
                          data-testid={`update-project-customer-form-${link.id}`}
                          className="flex items-center gap-1.5"
                        >
                          <input type="hidden" name="linkId" value={link.id} />
                          <select
                            name="role"
                            aria-label="Role"
                            defaultValue={link.role}
                            className="bg-background rounded border px-2 py-1 text-xs"
                          >
                            {CUSTOMER_LINK_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {formatCustomerRole(role)}
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1 text-xs">
                            <input
                              type="checkbox"
                              name="isPrimary"
                              defaultChecked={link.isPrimary}
                            />
                            Primary
                          </label>
                          <button
                            type="submit"
                            className={SECONDARY_BUTTON_CLASS}
                          >
                            Update
                          </button>
                        </form>
                        <form
                          action={onUnlinkCustomerLink}
                          data-testid={`unlink-project-customer-form-${link.id}`}
                        >
                          <input type="hidden" name="linkId" value={link.id} />
                          <button
                            type="submit"
                            className={DESTRUCTIVE_BUTTON_CLASS}
                          >
                            Unlink
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form
          action={onLinkCustomer}
          data-testid="link-project-customer-form"
          className="flex flex-wrap items-end gap-2 rounded border p-3"
        >
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Customer
            <CustomerSelectField
              customers={unlinkedCustomers}
              name="billingCustomerId"
              required
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Role
            <select
              name="role"
              defaultValue={links.length === 0 ? 'primary' : 'sponsor'}
              className={INPUT_CLASS}
            >
              {CUSTOMER_LINK_ROLES.map((role) => (
                <option key={role} value={role}>
                  {formatCustomerRole(role)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 py-1.5 text-xs">
            <input
              type="checkbox"
              name="isPrimary"
              defaultChecked={links.length === 0}
            />
            Primary client
          </label>

          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Link customer
          </button>
        </form>
      </section>

      <section
        className="space-y-3"
        aria-labelledby="project-engagements-heading"
      >
        <h3 id="project-engagements-heading" className="text-base font-medium">
          Engagements ({engagements.length})
        </h3>

        {engagements.length === 0 ? (
          <p
            className="text-muted-foreground text-sm"
            data-testid="project-engagements-empty"
          >
            No engagements linked to this project yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <table
              className="w-full text-left text-sm"
              data-testid="project-engagements-table"
            >
              <thead>
                <tr className="text-muted-foreground border-b text-xs">
                  <th className="px-3 py-2 font-medium">Engagement</th>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Project role</th>
                  <th className="px-3 py-2 font-medium">Warranty</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {engagements.map((engagement) => {
                  const link = engagement.projects.find(
                    (p) => p.projectId === projectId
                  )
                  return (
                    <tr
                      key={engagement.id}
                      className="border-b last:border-b-0"
                    >
                      <td className="px-3 py-2">
                        <a
                          href={engagementDetailHref(engagement.id)}
                          className="text-primary font-medium hover:underline"
                        >
                          {engagement.key} — {engagement.name}
                        </a>
                      </td>
                      <td className="px-3 py-2">
                        <a
                          href={customerDetailHref(
                            engagement.billingCustomerId
                          )}
                          className="text-primary hover:underline"
                        >
                          {engagement.customer?.name ??
                            engagement.billingCustomerId}
                        </a>
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {formatEngagementType(engagement.type)}
                      </td>
                      <td className="px-3 py-2">
                        <EngagementStatusBadge status={engagement.status} />
                      </td>
                      <td className="px-3 py-2">
                        <span className="bg-muted inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
                          {link ? formatEngagementProjectRole(link.role) : '—'}
                        </span>
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {formatUnixDay(engagement.warrantyEndsAt)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <form
                          action={onUnlinkEngagement}
                          data-testid={`unlink-project-engagement-form-${engagement.id}`}
                        >
                          <input
                            type="hidden"
                            name="engagementId"
                            value={engagement.id}
                          />
                          <button
                            type="submit"
                            className={DESTRUCTIVE_BUTTON_CLASS}
                          >
                            Unlink
                          </button>
                        </form>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <form
          action={onLinkEngagement}
          data-testid="link-project-engagement-form"
          className="flex flex-wrap items-end gap-2 rounded border p-3"
        >
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Engagement
            <EngagementSelectField
              engagements={unlinkedEngagements}
              name="engagementId"
              required
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Role
            <select name="role" defaultValue="affected" className={INPUT_CLASS}>
              {ENGAGEMENT_PROJECT_ROLES.map((role) => (
                <option key={role} value={role}>
                  {formatEngagementProjectRole(role)}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Link engagement
          </button>
        </form>
      </section>
    </div>
  )
}
