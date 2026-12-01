import { CatalogUsageData } from '@/features/delivery/components/catalog-usage'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { projects } from '@/lib/clients/projects'
import {
  CatalogFacts,
  LifecycleBadge,
  OptionDescriptorsList,
} from '@/features/delivery/components/catalog-entries'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Catalogue harness' }

async function HarnessDetailData({
  orgId,
  harnessKey,
}: {
  orgId: string
  harnessKey: string
}) {
  const [harnessResult, bindingsResult] = await Promise.all([
    projects.delivery.catalog.harness(orgId, harnessKey),
    projects.delivery.catalog.harnessModels(orgId, {
      harness: harnessKey,
      limit: 100,
    }),
  ])
  if (harnessResult.error)
    return (
      <Callout tone="negative" role="alert" label="Harness unavailable">
        {harnessResult.error.message}
      </Callout>
    )
  const harness = harnessResult.data
  const organization = harness.organizationKey
    ? await projects.delivery.catalog.organization(
        orgId,
        harness.organizationKey
      )
    : null
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-fg text-heading font-medium">{harness.name}</h2>
        <LifecycleBadge value={harness.status ?? null} />
      </div>
      <Card>
        <CardContent>
          <CatalogFacts
            facts={[
              { label: 'Key', value: harness.key },
              { label: 'Kind', value: harness.kind ?? null },
              {
                label: 'Steward',
                value:
                  organization?.data?.name ??
                  harness.organizationKey ??
                  'Unknown',
              },
              {
                label: 'Repository',
                value: harness.repositoryUrl ?? 'Unknown',
              },
              {
                label: 'Verification',
                value: harness.verificationStatus ?? 'Unknown',
              },
              { label: 'Source', value: harness.sourceKey ?? 'Unknown' },
              {
                label: 'Capabilities',
                value:
                  harness.capabilities.length > 0
                    ? harness.capabilities.join(', ')
                    : null,
              },
              {
                label: 'Open source',
                value:
                  harness.openSource === null ||
                  harness.openSource === undefined
                    ? null
                    : harness.openSource
                      ? 'Yes'
                      : 'No',
              },
              {
                label: 'Documentation',
                value: harness.documentationUrl ?? null,
              },
            ]}
          />
        </CardContent>
      </Card>
      {harness.organizationKey ? (
        <Link
          href={`/runs/ai-catalog/organizations/${encodeURIComponent(harness.organizationKey)}`}
        >
          Organization details
        </Link>
      ) : null}
      {organization?.error ? (
        <Callout tone="negative" role="alert" label="Organization unavailable">
          {organization.error.message}
        </Callout>
      ) : null}
      <section aria-label="Exposed models" className="flex flex-col gap-3">
        <h3 className="text-fg text-small font-medium">
          Models currently exposed
        </h3>
        <Card>
          <CardContent>
            {bindingsResult.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Model exposures unavailable"
              >
                {bindingsResult.error.message}
              </Callout>
            ) : (
              <OptionDescriptorsList bindings={bindings} />
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

export default async function AiCatalogHarnessPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { key } = await params
  if (!key.trim()) notFound()
  return (
    <Page>
      <PageBack
        href="/runs/ai-catalog?tab=harnesses"
        label="AI Runtime Catalogue"
      />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/runs/ai-catalog?tab=harnesses" className="hover:text-fg">
            AI Runtime Catalogue
          </Link>
        </p>
        <PageTitle>{decodeURIComponent(key)}</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-52" />}>
        <HarnessDetailData orgId={orgId} harnessKey={key} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-24" />}>
        <CatalogUsageData orgId={orgId} kind="harness" entryKey={key} />
      </Suspense>
    </Page>
  )
}
