import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CatalogNav } from '../_components/catalog-nav'
import { AiPlansTable } from '../_components/catalog-tables'

export const metadata: Metadata = { title: 'AI plans' }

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
      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-48" />}>
            <PlansListData orgId={orgId} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
