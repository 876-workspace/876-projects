import { notFound } from 'next/navigation'
import Link from 'next/link'

import { Briefcase } from '@/components/ui/icons'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { CustomerAvatar } from '@/design-system/primitives/customer-avatar'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { RecordStepper } from '@/features/records/record-stepper'
import { recordDisplayName } from '@/lib/records/display-name'

import {
  customerDetailHref,
  customersOrgHref,
  engagementsListHref,
} from '../data/hrefs'
import {
  isMissingRecord,
  loadCustomerRecord,
  loadEngagementRecord,
} from '../data/record-loaders'
import {
  formatContactName,
  formatEngagementStatus,
  formatEngagementType,
} from './constants'

/** The customer's header, drawn by the Customers layout. */
export async function CustomerRecordHeader({
  customerId,
}: {
  customerId: string
}) {
  const loaded = await loadCustomerRecord(customerId)
  if (loaded.status === 'error') {
    if (isMissingRecord(loaded.code)) notFound()
    // The page under this says why the customer could not be read.
    return null
  }
  const customer = loaded.data
  return (
    <>
      <RecordStepper
        recordId={customerId}
        basePath={customersOrgHref()}
        listLabel="Customers"
        noun="customer"
      />
      <RecordDetail.Header
        media={
          <CustomerAvatar name={customer.name} shape="rounded" size="lg" />
        }
        title={customer.name}
        meta={[
          <span key="status" className="capitalize">
            {customer.status}
          </span>,
          customer.customerType,
          customer.primaryContact
            ? formatContactName(customer.primaryContact)
            : null,
        ]}
      />
    </>
  )
}

/** The engagement's header, drawn by the Customers layout. */
export async function EngagementRecordHeader({
  engagementId,
}: {
  engagementId: string
}) {
  const loaded = await loadEngagementRecord(engagementId)
  if (loaded.status === 'error') {
    if (isMissingRecord(loaded.code)) notFound()
    return null
  }
  const engagement = loaded.data
  return (
    <>
      <RecordStepper
        recordId={engagementId}
        basePath={engagementsListHref()}
        listLabel="Engagements"
        noun="engagement"
      />
      <RecordDetail.Header
        media={
          <IconTile tone="blue" variant="solid" size="xl">
            <Briefcase aria-hidden="true" />
          </IconTile>
        }
        title={`${engagement.key} — ${engagement.name}`}
        name={engagement.name}
        meta={[
          <Link
            key="customer"
            href={customerDetailHref(engagement.billingCustomerId)}
            className="hover:underline"
          >
            {recordDisplayName(
              engagement.customer?.name,
              'Customer unavailable',
              engagement.billingCustomerId
            )}
          </Link>,
          formatEngagementType(engagement.type),
          formatEngagementStatus(engagement.status),
          engagement.billingProjectId
            ? `Billing: ${engagement.billingProjectId}`
            : null,
        ]}
      />
    </>
  )
}
