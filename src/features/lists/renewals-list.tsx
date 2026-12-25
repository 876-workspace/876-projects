'use client'

import { useState } from 'react'
import type { RenewalListRow } from '@876/projects/contracts'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { engagementDetailHref } from '@/features/customers/data/hrefs'
import { formatDate } from '@/features/projects/format-date'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  CustomerCell,
  customerGroupLabel,
  EngagementCell,
} from './customer-cells'
import { choiceLabel, DateCell, RecordName, StatusCell } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.renewals'
/** The same line as the Due soon view draws. */
const SOON_DAYS = 30

const nameOf = ({
  kind,
  agreementTitle,
  agreementNumber,
  engagementName,
}: RenewalListRow) =>
  kind === 'agreement_expiry'
    ? (agreementTitle ??
      (agreementNumber === null ? 'Agreement' : `AGR-${agreementNumber}`))
    : `Warranty on ${engagementName ?? 'an engagement'}`

const hrefOf = ({ engagementId }: RenewalListRow) =>
  engagementId ? engagementDetailHref(engagementId) : undefined

const engagementOf = ({
  engagementId,
  engagementKey,
  engagementName,
}: RenewalListRow) =>
  engagementId
    ? {
        id: engagementId,
        key: engagementKey ?? '',
        name: engagementName ?? engagementKey ?? 'Engagement',
      }
    : null

const dueOf = ({ isExpired, daysRemaining }: RenewalListRow) =>
  isExpired ? 'past' : daysRemaining <= SOON_DAYS ? 'soon' : 'later'

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`
const leftOf = ({ isExpired, daysRemaining }: RenewalListRow) =>
  isExpired ? `Ended ${days(Math.abs(daysRemaining))} ago` : days(daysRemaining)

const definitionFor = (
  open: (renewal: RenewalListRow) => void
): ListDefinition<RenewalListRow> => ({
  copy: {
    section: 'Renewals',
    noun: 'renewals',
    empty: {
      title: 'Nothing to renew',
      description: 'Agreements that expire and warranties that end show here.',
    },
    noResults: { title: 'No renewals match' },
    error: { title: 'Renewals could not be loaded' },
  },
  searchPlaceholder: 'Search renewals…',
  href: hrefOf,
  columns: () => ({
    renewal: {
      cell: (renewal) => (
        <RecordName name={nameOf(renewal)} href={hrefOf(renewal)} />
      ),
    },
    kind: {
      cell: ({ kind }) => choiceLabel(RESOURCE, 'kind', kind),
      cellClassName: 'text-fg-muted',
    },
    customer: {
      cell: ({ billingCustomerId, customerName }) => (
        <CustomerCell id={billingCustomerId} name={customerName} />
      ),
    },
    engagement: {
      cell: (renewal) => <EngagementCell engagement={engagementOf(renewal)} />,
    },
    due: {
      cell: ({ dueAt }) => <DateCell value={dueAt} />,
      cellClassName: 'tabular-nums',
    },
    remaining: {
      cell: (renewal) => {
        const due = dueOf(renewal)
        return due === 'later' ? (
          <span className="text-fg-muted">{leftOf(renewal)}</span>
        ) : (
          <StatusCell
            label={leftOf(renewal)}
            tone={due === 'past' ? 'negative' : 'warning'}
          />
        )
      },
    },
  }),
  phoneRow: () => ({
    label: (renewal) => `Open ${nameOf(renewal)}`,
    primary: nameOf,
    secondary: (renewal) => [renewal.customerName, leftOf(renewal)],
    meta: ({ dueAt }) => formatDate(dueAt),
  }),
  groupValue: (renewal, field) => {
    if (field === 'due') return dueOf(renewal)
    if (field === 'kind') return renewal.kind
    return field === 'customer' ? renewal.billingCustomerId : null
  },
  groupLabel: customerGroupLabel,
  rowActions: (renewal) => [
    { label: 'Read reminder draft', onSelect: () => open(renewal) },
  ],
})

/** What ends soon, each with a reminder drafted for a person to send. */
export function RenewalsList({
  served,
}: {
  served: ServedRows<ListPage<RenewalListRow>>
}) {
  const [reading, setReading] = useState<RenewalListRow | null>(null)
  const [definition] = useState(() => definitionFor(setReading))
  return (
    <>
      <ListSection definition={definition} served={served} />
      {reading ? (
        <Dialog open onOpenChange={() => setReading(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{reading.subject}</DialogTitle>
              <DialogDescription>
                {reading.recipientEmail
                  ? `A draft to ${reading.recipientName ?? 'the client'} at ${reading.recipientEmail}. Nothing is sent for you.`
                  : reading.recipientUnavailable
                    ? 'A draft. Billing could not be reached, so the person to write to is unknown. Nothing is sent for you.'
                    : 'A draft. No email address is on file for this customer. Nothing is sent for you.'}
              </DialogDescription>
            </DialogHeader>
            <p className="whitespace-pre-wrap">{reading.body}</p>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}
