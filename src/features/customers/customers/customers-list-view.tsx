import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type { CustomerSummaryDto } from '@876/projects/customers'
import { customerDetailHref, customersOrgHref } from '../data/hrefs.js'
import { formatContactName } from './constants.js'
import {
  CustomersSubnav,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'

export type CustomersListViewProps = {
  customers: readonly CustomerSummaryDto[]
  query?: string
  statusFilter?: 'ACTIVE' | 'ARCHIVED'
}

export function CustomersListView({
  customers,
  query = '',
  statusFilter,
}: CustomersListViewProps): ReactNode {
  return (
    <div className="space-y-6" data-testid="customers-list-view">
      <CustomersSubnav active="customers" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Customers</PageTitle>
        <span className="text-muted-foreground text-xs">
          {customers.length} {customers.length === 1 ? 'customer' : 'customers'}
        </span>
      </div>

      <form
        method="get"
        action={customersOrgHref()}
        data-testid="customers-filter-form"
        className="flex flex-wrap items-end gap-2"
      >
        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Search
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Name, company, or email"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Status
          <select
            name="status"
            defaultValue={statusFilter ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </label>

        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          Filter
        </button>

        {query || statusFilter ? (
          <a href={customersOrgHref()} className={SECONDARY_BUTTON_CLASS}>
            Clear
          </a>
        ) : null}
      </form>

      {customers.length === 0 ? (
        <p
          className="text-muted-foreground rounded border p-6 text-sm"
          data-testid="customers-empty"
        >
          No customers found.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <table
            className="w-full text-left text-sm"
            data-testid="customers-table"
          >
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Primary contact</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Projects</th>
                <th className="px-3 py-2 text-right font-medium">
                  Engagements
                </th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id} className="border-b last:border-b-0">
                  <td className="px-3 py-2">
                    <a
                      href={customerDetailHref(customer.id)}
                      className="text-primary font-medium hover:underline"
                    >
                      {customer.name}
                    </a>
                    {customer.companyName &&
                    customer.companyName !== customer.name ? (
                      <div className="text-muted-foreground text-xs">
                        {customer.companyName}
                      </div>
                    ) : null}
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-xs">
                    {customer.customerType}
                    {customer.customerKind ? ` · ${customer.customerKind}` : ''}
                  </td>
                  <td className="px-3 py-2">
                    <div>{formatContactName(customer.primaryContact)}</div>
                    <div className="text-muted-foreground text-xs">
                      {customer.primaryContact?.email ?? customer.email ?? '—'}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <span className="bg-muted text-foreground inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
                      {customer.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {customer.projectLinkCount}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {customer.engagementCount}
                    {customer.activeEngagementCount > 0 ? (
                      <span className="text-muted-foreground ml-1 text-xs">
                        ({customer.activeEngagementCount} active)
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
