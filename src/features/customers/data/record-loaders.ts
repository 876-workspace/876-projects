import 'server-only'

import { cache } from 'react'

import { resolveHostedPageProps } from '@/app-host/hosted-page-props'

import { loadCustomerDetail, loadEngagementDetail } from './loaders'

/*
 * The record reads the Customers layout shares with its page. Each is
 * request-cached. Call only after checking that the caller may open Customers.
 */

const context = () => resolveHostedPageProps(Promise.resolve({}))

export const loadCustomerRecord = cache(async (customerId: string) =>
  loadCustomerDetail(await context(), customerId)
)

export const loadEngagementRecord = cache(async (engagementId: string) =>
  loadEngagementDetail(await context(), engagementId)
)

const MISSING = new Set([
  'billing/customer-not-found',
  'crm/customer-not-found',
  'projects/customers-not-found',
  'projects/customers-billing-customer-not-found',
  'projects/customers-engagement-not-found',
])

/** A missing record, and one the caller may not see. */
export const isMissingRecord = (code: string | undefined) =>
  code !== undefined && MISSING.has(code)
