'use client'

import type { CustomerListRow } from '@876/projects/contracts'

import { customerDetailHref } from '@/features/customers/data/hrefs'
import { formatContactName } from '@/features/customers/customers/constants'
import type { ServedRows } from '@/lib/views/view-list-request'

import { CustomerMark } from '@/design-system/primitives/record-mark'

import { NONE, RecordName, StatusCell } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const isArchived = ({ status }: CustomerListRow) =>
  status.toUpperCase() === 'ARCHIVED'

/** The billing service names types in capitals, such as `BUSINESS`. */
const typeOf = ({ customerType, customerKind }: CustomerListRow) => {
  const words = (customerKind ?? customerType)
    .toLowerCase()
    .replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const contactOf = ({ primaryContact, email }: CustomerListRow) =>
  primaryContact ? formatContactName(primaryContact) : email

const count = (total: number, noun: string) =>
  `${total} ${noun}${total === 1 ? '' : 's'}`

const definition: ListDefinition<CustomerListRow> = {
  copy: {
    section: 'Customers',
    noun: 'customers',
    empty: {
      title: 'No customers yet',
      description: 'Customers come from your billing directory.',
    },
    noResults: { title: 'No customers match' },
    error: {
      title: 'Customers could not be loaded',
      causes: {
        'projects/billing-unavailable': {
          title: 'Billing is temporarily unavailable',
          description:
            'Customer records could not be loaded. Nothing about them has changed.',
        },
        'projects/customers-billing-not-configured': {
          title: 'The billing customer directory is not configured',
          description:
            'Ask your workspace administrator to connect a billing provider before using this directory.',
        },
      },
    },
  },
  searchPlaceholder: 'Search customers…',
  href: ({ id }) => customerDetailHref(id),
  columns: () => ({
    customer: {
      cell: (customer) => (
        <RecordName
          name={customer.name}
          href={customerDetailHref(customer.id)}
          detail={customer.organizationName}
          mark={<CustomerMark name={customer.name} />}
        />
      ),
    },
    type: { cell: typeOf, cellClassName: 'text-fg-muted' },
    contact: { cell: (customer) => contactOf(customer) ?? NONE },
    status: {
      cell: (customer) =>
        isArchived(customer) ? (
          <StatusCell label="Archived" tone="neutral" />
        ) : (
          <StatusCell label="Active" tone="positive" />
        ),
    },
    projects: {
      cell: ({ projectLinkCount }) => projectLinkCount,
      cellClassName: 'tabular-nums',
    },
    engagements: {
      cell: ({ engagementCount, activeEngagementCount }) =>
        activeEngagementCount > 0
          ? `${engagementCount} (${activeEngagementCount} active)`
          : engagementCount,
      cellClassName: 'tabular-nums',
    },
    currency: {
      cell: ({ defaultCurrency }) => defaultCurrency?.toUpperCase() ?? NONE,
      cellClassName: 'text-fg-muted',
    },
  }),
  phoneRow: () => ({
    label: ({ name }) => `Open ${name}`,
    leading: ({ name }) => <CustomerMark name={name} />,
    primary: ({ name }) => name,
    secondary: (customer) => [
      isArchived(customer) ? 'Archived' : null,
      contactOf(customer),
      count(customer.engagementCount, 'engagement'),
    ],
  }),
}

/** Customers from the billing directory; they are added and changed there. */
export const CustomersList = ({
  served,
}: {
  served: ServedRows<ListPage<CustomerListRow>>
}) => <ListSection definition={definition} served={served} />
