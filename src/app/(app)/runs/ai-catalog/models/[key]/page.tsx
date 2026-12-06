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

export const metadata: Metadata = { title: 'Catalogue model' }

async function ModelDetailData({
  orgId,
  modelKey,
}: {
  orgId: string
  modelKey: string
}) {
  const [modelResult, bindingsResult, providerBindings] = await Promise.all([
    projects.delivery.catalog.model(orgId, modelKey),
    projects.delivery.catalog.harnessModels(orgId, {
      model: modelKey,
      limit: 100,
    }),
    projects.delivery.catalog.providerModels(orgId, {
      model: modelKey,
      limit: 100,
    }),
  ])
  if (modelResult.error)
    return (
      <Callout tone="negative" role="alert" label="Model unavailable">
        {modelResult.error.message}
      </Callout>
    )
  const model = modelResult.data
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-fg text-heading font-medium">{model.name}</h2>
        <LifecycleBadge value={model.lifecycle ?? null} />
      </div>
      <Card>
        <CardContent>
          <CatalogFacts
            facts={[
              { label: 'Canonical key', value: model.key },
              { label: 'Provider', value: model.providerKey },
              { label: 'Family', value: model.familyKey ?? null },
              {
                label: 'Developer organization',
                value: model.developerOrgKey ?? 'Unknown',
              },
              {
                label: 'Verification',
                value: model.verificationStatus ?? 'Unknown',
              },
              { label: 'Source', value: model.sourceKey ?? 'Unknown' },
              {
                label: 'Aliases',
                value: model.aliases.join(', ') || 'None recorded',
              },
              {
                label: 'First seen',
                value:
                  model.firstSeenAt == null
                    ? 'Unknown'
                    : new Date(model.firstSeenAt * 1000).toISOString(),
              },
              {
                label: 'Last seen',
                value:
                  model.lastSeenAt == null
                    ? 'Unknown'
                    : new Date(model.lastSeenAt * 1000).toISOString(),
              },
              {
                label: 'Last verified',
                value:
                  model.lastVerifiedAt == null
                    ? 'Unknown'
                    : new Date(model.lastVerifiedAt * 1000).toISOString(),
              },
              {
                label: 'Capabilities',
                value: model.capabilities
                  ? Object.entries(model.capabilities)
                      .filter(([, supported]) => supported)
                      .map(([capability]) => capability)
                      .join(', ') || null
                  : null,
              },
              {
                label: 'Context window',
                value: model.contextWindow ? String(model.contextWindow) : null,
              },
              {
                label: 'Max output tokens',
                value: model.maxOutputTokens
                  ? String(model.maxOutputTokens)
                  : null,
              },
              { label: 'Documentation', value: model.documentationUrl ?? null },
            ]}
          />
        </CardContent>
      </Card>
      <div className="flex gap-4 text-xs">
        <Link
          href={`/runs/ai-catalog/providers/${encodeURIComponent(model.providerKey)}`}
        >
          Native provider
        </Link>
        {model.developerOrgKey ? (
          <Link
            href={`/runs/ai-catalog/organizations/${encodeURIComponent(model.developerOrgKey)}`}
          >
            Developer organization
          </Link>
        ) : null}
      </div>
      <section aria-label="Provider-native runtime controls">
        <h3 className="text-sm font-medium">
          Provider-native runtime controls
        </h3>
        {providerBindings.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Provider controls unavailable"
          >
            {providerBindings.error.message}
          </Callout>
        ) : (
          <OptionDescriptorsList bindings={providerBindings.data.data} />
        )}
      </section>
      <section
        aria-label="Harness availability"
        className="flex flex-col gap-3"
      >
        <h3 className="text-fg text-small font-medium">Harness availability</h3>
        <Card>
          <CardContent>
            {bindingsResult.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Harness exposures unavailable"
              >
                {bindingsResult.error.message}
              </Callout>
            ) : (
              <OptionDescriptorsList bindings={bindings} />
            )}
            {!bindingsResult.error && bindingsResult.data.has_more ? (
              <p>
                More harness exposures are available through catalogue
                discovery.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

export default async function AiCatalogModelPage({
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
        href="/runs/ai-catalog?tab=models"
        label="AI Runtime Catalogue"
      />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/runs/ai-catalog?tab=models" className="hover:text-fg">
            AI Runtime Catalogue
          </Link>
        </p>
        <PageTitle>{decodeURIComponent(key)}</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-52" />}>
        <ModelDetailData orgId={orgId} modelKey={key} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-24" />}>
        <CatalogUsageData orgId={orgId} kind="model" entryKey={key} />
      </Suspense>
    </Page>
  )
}
