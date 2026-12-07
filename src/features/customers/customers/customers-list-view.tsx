import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type { CustomerSummaryDto } from '@876/projects/customers'
import { customersOrgHref } from '../data/hrefs.js'
import { CustomersListTable } from './customers-list-table.js'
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
        <CustomersListTable customers={customers} />
      )}
    </div>
  )
}
