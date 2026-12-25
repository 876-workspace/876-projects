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
import { ProvidersTable } from '../_components/catalog-tables'

export const metadata: Metadata = { title: 'AI providers' }

async function ProvidersListData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.providers(orgId, {
    limit: 100,
  })
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Providers unavailable">
        {result.error.message}
      </Callout>
    )
  return <ProvidersTable rows={result.data.data} />
}

export default async function AiCatalogProvidersPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <PageTitle>AI catalogue</PageTitle>
      </PageHeader>
      <CatalogNav active="providers" />
      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-48" />}>
            <ProvidersListData orgId={orgId} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
