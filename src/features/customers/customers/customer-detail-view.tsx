import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type {
  CustomerDetailDto,
  CustomerProjectSummary,
} from '@876/projects/customers'
import {
  customersOrgHref,
  engagementDetailHref,
  engagementsListHref,
  projectClientHref,
} from '../data/hrefs.js'
import {
  CUSTOMER_LINK_ROLES,
  formatContactName,
  formatCustomerRole,
  formatEngagementType,
  formatUnixDay,
} from './constants.js'
import { relatedRowsHref } from '@/lib/views/related-rows-href'
import { CustomersTabs } from './customers-tabs.js'
import {
  CreateEngagementForm,
  CustomerLinkRoleBadge,
  DESTRUCTIVE_BUTTON_CLASS,
  EngagementStatusBadge,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  ProjectSelectField,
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

export type CustomerDetailViewProps = {
  customer: CustomerDetailDto
  projects: readonly CustomerProjectSummary[]
  defaultOwnerUserId: string
  onLinkProject: FormAction
  onUpdateLink: FormAction
  onUnlinkProject: FormAction
  onCreateEngagement: FormAction
  /** Client access panel; rendered last when the page provides it. */
  contactAccessPanel?: ReactNode
}

export function CustomerDetailView({
  customer,
  projects,
  defaultOwnerUserId,
  onLinkProject,
  onUpdateLink,
  onUnlinkProject,
  onCreateEngagement,
  contactAccessPanel,
}: CustomerDetailViewProps): ReactNode {
  const linkedProjectIds = new Set(
    customer.projectLinks.map((link) => link.projectId)
  )
  const unlinkedProjects = projects.filter((p) => !linkedProjectIds.has(p.id))

  return (
    <div className="space-y-6" data-testid="customer-detail-view">
      <CustomersTabs />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div>
          <div className="text-muted-foreground text-xs">
            <a
              href={customersOrgHref()}
              className="text-primary hover:underline"
            >
              Customers
            </a>{' '}
            / {customer.name}
          </div>
          <PageTitle className="mt-1">{customer.name}</PageTitle>
        </div>
        <span className="bg-muted inline-flex items-center rounded px-2.5 py-1 text-xs font-medium">
          {customer.status}
        </span>
      </div>

      <dl className="grid gap-3 rounded border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-muted-foreground text-xs">Organization name</dt>
          <dd className="font-medium">{customer.organizationName ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Type / Kind</dt>
          <dd className="font-medium">
            {customer.customerType}
            {customer.customerKind ? ` · ${customer.customerKind}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Primary contact</dt>
          <dd className="font-medium">
            {formatContactName(customer.primaryContact)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Email / Phone</dt>
          <dd className="font-medium">
            {customer.email ?? customer.primaryContact?.email ?? '—'}
            {customer.phone || customer.workPhone
              ? ` · ${customer.phone ?? customer.workPhone}`
              : ''}
          </dd>
        </div>
      </dl>

      <section
        className="space-y-3"
        aria-labelledby="customer-projects-heading"
      >
        <h3 id="customer-projects-heading" className="text-base font-medium">
          Linked projects ({customer.projectLinks.length})
        </h3>

        {customer.projectLinks.length === 0 ? (
          <p
            className="text-muted-foreground text-sm"
            data-testid="customer-links-empty"
          >
            No projects linked to this customer yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <Table data-testid="customer-links-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Linked</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customer.projectLinks.map((link) => (
                  <TableRow key={link.id}>
                    <TableCell className="whitespace-normal">
                      <a
                        href={projectClientHref(link.projectId)}
                        className="text-primary font-medium hover:underline"
                      >
                        {link.project
                          ? `${link.project.key} — ${link.project.name}`
                          : link.projectId}
                      </a>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <CustomerLinkRoleBadge
                        role={link.role}
                        isPrimary={link.isPrimary}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {formatUnixDay(link.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <GuardedForm
                          action={onUpdateLink}
                          data-testid={`update-customer-link-form-${link.id}`}
                          className="flex items-center gap-1.5"
                        >
                          <input type="hidden" name="linkId" value={link.id} />
                          <input
                            type="hidden"
                            name="projectId"
                            value={link.projectId}
                          />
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
                        </GuardedForm>
                        <form
                          action={onUnlinkProject}
                          data-testid={`unlink-customer-link-form-${link.id}`}
                        >
                          <input type="hidden" name="linkId" value={link.id} />
                          <input
                            type="hidden"
                            name="projectId"
                            value={link.projectId}
                          />
                          <button
                            type="submit"
                            className={DESTRUCTIVE_BUTTON_CLASS}
                          >
                            Unlink
                          </button>
                        </form>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <GuardedForm
          action={onLinkProject}
          data-testid="link-customer-project-form"
          className="flex flex-wrap items-end gap-2 rounded border p-3"
        >
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Project
            <ProjectSelectField
              projects={unlinkedProjects}
              excluded={[...linkedProjectIds]}
              name="projectId"
              required
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Role
            <select
              name="role"
              defaultValue="stakeholder"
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
            <input type="checkbox" name="isPrimary" />
            Set as primary client
          </label>

          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Link project
          </button>
        </GuardedForm>
      </section>

      <section
        className="space-y-3"
        aria-labelledby="customer-engagements-heading"
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id="customer-engagements-heading"
            className="text-base font-medium"
          >
            Engagements ({customer.engagements.length})
          </h3>
          <a
            href={relatedRowsHref(
              engagementsListHref(),
              'customer',
              customer.id
            )}
            className="text-primary text-xs hover:underline"
          >
            Filter in engagements list
          </a>
        </div>

        {customer.engagements.length === 0 ? (
          <p
            className="text-muted-foreground text-sm"
            data-testid="customer-engagements-empty"
          >
            No engagements recorded for this customer.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <Table data-testid="customer-engagements-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Engagement</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Warranty</TableHead>
                  <TableHead className="text-right">Projects</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customer.engagements.map((engagement) => (
                  <TableRow key={engagement.id}>
                    <TableCell className="whitespace-normal">
                      <a
                        href={engagementDetailHref(engagement.id)}
                        className="text-primary font-medium hover:underline"
                      >
                        {engagement.key} — {engagement.name}
                      </a>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {formatEngagementType(engagement.type)}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <EngagementStatusBadge status={engagement.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {formatUnixDay(engagement.targetEndAt)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {formatUnixDay(engagement.warrantyEndsAt)}
                    </TableCell>
                    <TableCell className="text-right whitespace-normal">
                      {engagement.projects.length}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <CreateEngagementForm
          action={onCreateEngagement}
          projects={projects}
          defaultCustomerId={customer.id}
          defaultOwnerUserId={defaultOwnerUserId}
          defaultPrimaryContactId={customer.primaryContact?.id ?? ''}
        />
      </section>

      {contactAccessPanel ?? null}
    </div>
  )
}
