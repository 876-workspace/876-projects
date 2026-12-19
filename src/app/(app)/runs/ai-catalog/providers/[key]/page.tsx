import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import type { AiModelPrice } from '@876/projects/contracts'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { ModelName } from '@/ai/catalog/model-name'
import {
  formatContextTierRule,
  formatDecimalPrice,
} from '@/ai/catalog/format'
import { CatalogUsageData } from '@/features/delivery/components/catalog-usage'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'

export const metadata: Metadata = { title: 'Catalogue provider' }

async function ProviderDetailData({
  orgId,
  providerKey,
}: {
  orgId: string
  providerKey: string
}) {
  const [providerResult, offeringsResult] = await Promise.all([
    projects.delivery.catalog.provider(orgId, providerKey),
    projects.delivery.catalog.providerModels(orgId, {
      provider: providerKey,
      limit: 50,
    }),
  ])

  if (providerResult.error) {
    return (
      <Callout tone="negative" role="alert" label="Provider unavailable">
        {providerResult.error.message}
      </Callout>
    )
  }

  const provider = providerResult.data
  const offerings = offeringsResult.error ? [] : offeringsResult.data.data

  const distinctModelKeys = [...new Set(offerings.map((o) => o.modelKey))]
  const pricesResult =
    distinctModelKeys.length > 0
      ? await projects.delivery.catalog.modelPricesBatch(
          orgId,
          distinctModelKeys
        )
      : null
  const priceEntries = distinctModelKeys.map((modelKey) => {
    const rows =
      pricesResult && !pricesResult.error
        ? (pricesResult.data.prices[modelKey] ?? [])
        : []
    const matching = rows.filter(
      (row) =>
        row.providerKey === providerKey ||
        row.routeKey === `direct:${providerKey}` ||
        row.routeKey === providerKey
    )
    return [modelKey, matching] as const
  })
  const pricesByModel = new Map<string, AiModelPrice[]>(priceEntries)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <AiBrandIcon
            iconKey={provider.iconKey}
            name={provider.name}
            size={24}
          />
          <PageTitle>{provider.name}</PageTitle>
        </div>
        <div className="text-fg-muted flex flex-wrap items-center gap-3 text-xs">
          <code className="font-mono">{provider.key}</code>
          {provider.organizationKey ? (
            <Link
              href={`/runs/ai-catalog/developers/${encodeURIComponent(provider.organizationKey)}`}
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              {provider.organizationKey}
            </Link>
          ) : null}
          {provider.websiteUrl ? (
            <a
              href={provider.websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              Website
            </a>
          ) : null}
          {provider.documentationUrl ? (
            <a
              href={provider.documentationUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              Documentation
            </a>
          ) : null}
        </div>
      </header>

      <section aria-label="Offerings and prices">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Offerings and prices
            </CardTitle>
          </CardHeader>
          <CardContent>
            {offeringsResult.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Offerings unavailable"
              >
                {offeringsResult.error.message}
              </Callout>
            ) : offerings.length === 0 ? (
              <p className="text-fg-muted text-small">
                No model offerings recorded for this provider.
              </p>
            ) : (
              <div className="min-w-0">
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-line text-fg-muted border-b text-xs font-medium">
                        <th className="py-2 pr-4 font-medium">Model</th>
                        <th className="py-2 pr-4 font-medium">
                          Provider identifier
                        </th>
                        <th className="py-2 pr-4 text-right font-medium">
                          Input / 1M
                        </th>
                        <th className="py-2 pr-4 text-right font-medium">
                          Output / 1M
                        </th>
                        <th className="py-2 text-right font-medium">
                          Cached / 1M
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-divider divide-y">
                      {offerings.map((offering) => {
                        const rows = pricesByModel.get(offering.modelKey) ?? []
                        const standard =
                          rows.find((r) => r.serviceTier === null) ??
                          rows[0] ??
                          null
                        const fast = rows.find((r) => r.serviceTier === 'fast')
                        const contextNotes = (standard?.pricingRules ?? [])
                          .map((rule) =>
                            formatContextTierRule(rule, standard?.currency)
                          )
                          .filter((note): note is string => Boolean(note))

                        return (
                          <tr key={offering.id} className="align-top">
                            <td className="py-2.5 pr-4 text-xs font-medium">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <ModelName
                                  modelKey={offering.modelKey}
                                  name={offering.modelKey}
                                  showEffort={false}
                                />
                                {offering.status === 'deprecated' ? (
                                  <Badge variant="pill" tone="warning">
                                    Deprecated
                                  </Badge>
                                ) : null}
                              </div>
                              {contextNotes.length > 0 ? (
                                <ul className="text-fg-muted text-caption mt-1 flex flex-col gap-0.5 font-normal">
                                  {contextNotes.map((note) => (
                                    <li key={note}>{note}</li>
                                  ))}
                                </ul>
                              ) : null}
                              {fast ? (
                                <p className="text-fg-muted text-caption mt-0.5 font-normal tabular-nums">
                                  Fast tier:{' '}
                                  {formatDecimalPrice(
                                    fast.inputPerMillion,
                                    fast.currency
                                  )}{' '}
                                  /{' '}
                                  {formatDecimalPrice(
                                    fast.outputPerMillion,
                                    fast.currency
                                  )}
                                </p>
                              ) : null}
                            </td>
                            <td className="text-fg-muted py-2.5 pr-4 font-mono text-xs break-all">
                              {offering.rawModelIdentifier}
                            </td>
                            <td className="text-fg py-2.5 pr-4 text-right text-xs tabular-nums">
                              {standard
                                ? formatDecimalPrice(
                                    standard.inputPerMillion,
                                    standard.currency
                                  )
                                : '—'}
                            </td>
                            <td className="text-fg py-2.5 pr-4 text-right text-xs tabular-nums">
                              {standard
                                ? formatDecimalPrice(
                                    standard.outputPerMillion,
                                    standard.currency
                                  )
                                : '—'}
                            </td>
                            <td className="text-fg-muted py-2.5 text-right text-xs tabular-nums">
                              {standard
                                ? formatDecimalPrice(
                                    standard.cachedInputPerMillion,
                                    standard.currency
                                  )
                                : '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-divider flex flex-col divide-y md:hidden">
                  {offerings.map((offering) => {
                    const rows = pricesByModel.get(offering.modelKey) ?? []
                    const standard =
                      rows.find((r) => r.serviceTier === null) ??
                      rows[0] ??
                      null
                    return (
                      <li
                        key={offering.id}
                        className="flex flex-col gap-1.5 py-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ModelName
                            modelKey={offering.modelKey}
                            name={offering.modelKey}
                            showEffort={false}
                            className="font-medium"
                          />
                          {offering.status === 'deprecated' ? (
                            <Badge variant="pill" tone="warning">
                              Deprecated
                            </Badge>
                          ) : null}
                        </div>
                        <code className="text-fg-muted font-mono break-all">
                          {offering.rawModelIdentifier}
                        </code>
                        <dl className="text-fg-muted grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
                          <div className="flex justify-between gap-2">
                            <dt>Input / 1M</dt>
                            <dd className="text-fg">
                              {standard
                                ? formatDecimalPrice(
                                    standard.inputPerMillion,
                                    standard.currency
                                  )
                                : '—'}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt>Output / 1M</dt>
                            <dd className="text-fg">
                              {standard
                                ? formatDecimalPrice(
                                    standard.outputPerMillion,
                                    standard.currency
                                  )
                                : '—'}
                            </dd>
                          </div>
                        </dl>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

export default async function AiCatalogProviderPage({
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
      <PageBack href="/runs/ai-catalog/providers" label="Providers" />
      <Suspense fallback={<Skeleton className="h-52" />}>
        <ProviderDetailData orgId={orgId} providerKey={decodedKey} />
      </Suspense>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-24" />}>
          <CatalogUsageData
            orgId={orgId}
            kind="provider"
            entryKey={decodedKey}
          />
        </Suspense>
      </div>
    </Page>
  )
}
