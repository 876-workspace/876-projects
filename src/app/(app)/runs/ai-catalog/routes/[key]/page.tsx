import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ModelName } from '@/ai/catalog/model-name'
import { CatalogFacts } from '@/features/delivery/components/catalog-entries'
import { CatalogUsageData } from '@/features/delivery/components/catalog-usage'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Catalogue route' }

async function RouteDetailData({
  orgId,
  routeKey,
}: {
  orgId: string
  routeKey: string
}) {
  const [routeResult, bindingsResult] = await Promise.all([
    projects.delivery.catalog.route(orgId, routeKey),
    projects.delivery.catalog.harnessModels(orgId, {
      route: routeKey,
      limit: 100,
    }),
  ])

  if (routeResult.error) {
    return (
      <Callout tone="negative" role="alert" label="Route unavailable">
        {routeResult.error.message}
      </Callout>
    )
  }

  const route = routeResult.data
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="876-page-title text-fg">{route.name}</h1>
        <div className="text-fg-muted flex flex-wrap items-center gap-3 text-xs">
          <code className="font-mono">{route.key}</code>
          {route.gatewayProviderKey ? (
            <Link
              href={`/runs/ai-catalog/providers/${encodeURIComponent(route.gatewayProviderKey)}`}
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              {route.gatewayProviderKey}
            </Link>
          ) : null}
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CatalogFacts
            facts={[
              { label: 'Key', value: route.key },
              { label: 'Kind', value: route.kind ?? '—' },
              { label: 'Status', value: route.status ?? '—' },
              {
                label: 'Gateway provider',
                value: route.gatewayProviderKey ?? '—',
              },
            ]}
          />
        </CardContent>
      </Card>

      <section aria-label="Harness bindings">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Harness bindings
            </CardTitle>
          </CardHeader>
          <CardContent>
            {bindingsResult.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Bindings unavailable"
              >
                {bindingsResult.error.message}
              </Callout>
            ) : bindings.length === 0 ? (
              <p className="text-fg-muted text-small">
                No harness bindings recorded for this route.
              </p>
            ) : (
              <ul className="divide-divider flex flex-col divide-y text-xs">
                {bindings.map((binding) => (
                  <li
                    key={binding.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <ModelName
                      modelKey={binding.modelKey}
                      name={binding.displayName ?? binding.modelKey}
                      showEffort={false}
                      className="font-medium"
                    />
                    <Link
                      href={`/runs/ai-catalog/harnesses/${encodeURIComponent(binding.harnessKey)}`}
                      className="text-fg-muted hover:text-fg underline-offset-4 hover:underline"
                    >
                      {binding.harnessKey}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

export default async function AiCatalogRoutePage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { key } = await params
  const decodedKey = decodeURIComponent(key)
  if (!decodedKey.trim()) notFound()

  return (
    <Page>
      <PageBack href="/runs/ai-catalog" label="AI catalogue" />
      <Suspense fallback={<Skeleton className="h-52" />}>
        <RouteDetailData orgId={orgId} routeKey={decodedKey} />
      </Suspense>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-24" />}>
          <CatalogUsageData
            orgId={orgId}
            kind="route"
            entryKey={decodedKey}
          />
        </Suspense>
      </div>
    </Page>
  )
}
