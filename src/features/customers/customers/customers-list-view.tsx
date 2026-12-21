import type { ReactNode } from 'react'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import type { ViewPreference } from '@/lib/personalization/views'
import type { CustomerSummaryDto } from '@876/projects/customers'
import { customersOrgHref } from '../data/hrefs.js'
import { CUSTOMER_STATUS_VIEWS } from './constants.js'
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
  statusValue?: string
  explicitStatus?: string
  statusPreference?: ViewPreference
}

export function CustomersListView({
  customers,
  query = '',
  statusValue = 'active',
  explicitStatus,
  statusPreference,
}: CustomersListViewProps): ReactNode {
  const clearHref = explicitStatus
    ? `${customersOrgHref()}?status=${encodeURIComponent(explicitStatus)}`
    : customersOrgHref()

  return (
    <div className="space-y-6" data-testid="customers-list-view">
      <CustomersSubnav active="customers" />

      <PageHeader.Root>
        <PageHeader.Title>
          
          <ViewHeading
            titleDropdown
            label="Customers"
            basePath={customersOrgHref()}
            resource="customers.status"
            initialPreference={statusPreference}
            value={statusValue}
            views={CUSTOMER_STATUS_VIEWS}
          />
        
          <p className="sr-only">{`${customers.length} ${customers.length === 1 ? 'customer' : 'customers'}`}</p>
        </PageHeader.Title>
      </PageHeader.Root>

      <form
        method="get"
        action={customersOrgHref()}
        data-testid="customers-filter-form"
        className="flex flex-wrap items-end gap-2"
      >
        {explicitStatus ? (
          <input type="hidden" name="status" value={explicitStatus} />
        ) : null}

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Search
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Name, organization, or email"
            className={INPUT_CLASS}
          />
        </label>

        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          Filter
        </button>

        {query ? (
          <a href={clearHref} className={SECONDARY_BUTTON_CLASS}>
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
