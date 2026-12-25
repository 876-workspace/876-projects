import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createElement } from 'react'

import { Briefcase, Mail, Phone } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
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

/** Built once at module scope: action icons travel through the phone registry. */
const EMAIL_ICON = createElement(Mail, { 'aria-hidden': true })
const CALL_ICON = createElement(Phone, { 'aria-hidden': true })

/** Email and Call for the primary contact, where the contact has them. */
function contactActions(
  contact:
    | {
        email?: string | null
        mobilePhone?: string | null
        workPhone?: string | null
      }
    | null
    | undefined
): PageAction[] {
  const actions: PageAction[] = []
  const email = contact?.email?.trim()
  const phone = contact?.mobilePhone?.trim() || contact?.workPhone?.trim()
  if (email)
    actions.push({
      id: 'customer.email',
      kind: 'link',
      href: `mailto:${email}`,
      label: 'Email',
      icon: EMAIL_ICON,
      placement: 'secondary',
    })
  if (phone)
    actions.push({
      id: 'customer.call',
      kind: 'link',
      href: `tel:${phone.replace(/\s+/g, '')}`,
      label: 'Call',
      icon: CALL_ICON,
      placement: 'secondary',
    })
  return actions
}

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
      <RecordDetail.QuickActions
        actions={contactActions(customer.primaryContact)}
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
