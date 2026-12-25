import type { ComponentProps } from 'react'

import { Page } from '@/design-system/layout/page'
import { CustomersTabs } from '@/features/customers/customers/customers-tabs'

import { PlanningListLayout } from './planning-list-layout'

/** One list of the Customers section, under the section's tabs. */
export const CustomerListLayout = (
  props: ComponentProps<typeof PlanningListLayout>
) => (
  <Page className="min-h-full gap-3 md:gap-4">
    <CustomersTabs />
    <PlanningListLayout {...props} />
  </Page>
)
