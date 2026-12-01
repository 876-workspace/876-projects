'use client'

import { RouteTabs } from '@/design-system/data/route-tabs'

const TABS = [
  { label: 'Machines', href: '/fleet', exact: true },
  { label: 'Usage', href: '/fleet/usage' },
  { label: 'Queue', href: '/fleet/queue' },
]

/** The three Fleet pages; a strip that scrolls sideways on a phone. */
export function FleetTabs() {
  return <RouteTabs tabs={TABS} />
}
