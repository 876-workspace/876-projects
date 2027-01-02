import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CatalogNav } from '../_components/catalog-nav'
import { AiPlansTable } from '../_components/catalog-tables'

export const metadata: Metadata = { title: 'AI plans' }

const COLUMNS = [
  'Plan',
  'Provider',
  'Price',
  'Included families',
  'Source',
].map((label) => ({ label }))

async function PlansListData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.aiPlans.list(orgId)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Plans unavailable">
        {result.error.message}
      </Callout>
    )
  return <AiPlansTable rows={result.data.plans} />
}

export default async function AiCatalogPlansPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <PageTitle>AI catalogue</PageTitle>
      </PageHeader>
      <CatalogNav active="plans" />
      <Card data-list-surface="">
        <CardContent>
          <Suspense
            fallback={<DataTableSkeleton columns={COLUMNS} card={false} />}
          >
            <PlansListData orgId={orgId} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
