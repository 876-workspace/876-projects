import { RouteTabs, type RouteTabItem } from '@/design-system/data/route-tabs'

import {
  agreementsRegisterHref,
  approvalsCentreHref,
  customersOrgHref,
  documentRegisterHref,
  engagementsListHref,
  renewalsHref,
  requestsInboxHref,
} from '../data/hrefs.js'

const SECTIONS: RouteTabItem[] = [
  { label: 'Engagements', href: engagementsListHref() },
  { label: 'Requests', href: requestsInboxHref() },
  { label: 'Approvals', href: approvalsCentreHref() },
  { label: 'Agreements', href: agreementsRegisterHref() },
  { label: 'Documents', href: documentRegisterHref() },
  { label: 'Renewals', href: renewalsHref() },
]
const TABS: RouteTabItem[] = [
  {
    label: 'Customers',
    href: customersOrgHref(),
    // Every other section lives under the same path.
    excludePrefixes: [
      ...SECTIONS.map(({ href }) => href),
      customersOrgHref(['change-orders']),
    ],
  },
  ...SECTIONS,
]

/** The sections of Customers, on each of its lists and record pages. */
export const CustomersTabs = () => (
  <RouteTabs tabs={TABS} aria-label="Customers navigation" />
)
