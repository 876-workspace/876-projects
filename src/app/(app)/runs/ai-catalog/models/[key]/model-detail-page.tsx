import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import type {
  AiHarnessModel,
  AiModelPrice,
  CostBasis,
} from '@876/projects/contracts'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  extractCapabilityLabels,
  extractModalities,
  extractModelEfforts,
  formatContextTierRule,
  formatDecimalPrice,
  formatTokenCount,
  formatUtcDate,
  isDeprecatedModel,
  isNewModel,
} from '@/ai/catalog/format'
import {
  costBasisLabel,
  formatCacheHitRate,
  formatUsd,
} from '@/features/delivery/components/timeline/timeline-model'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageHeader } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'


function impliedEffortOf(binding: AiHarnessModel): string | null {
  const implied = binding.impliedOptions
  if (!implied || typeof implied !== 'object') return null
  const value =
    implied['reasoning.effort'] ??
    implied['reasoningEffort'] ??
    implied['effort'] ??
    implied['reasoning.thinking-level']
  if (value === undefined || value === null) return null
  return String(value)
}

function collectModelEfforts(
  metadata: unknown,
  bindings: readonly AiHarnessModel[]
): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  const push = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    result.push(trimmed)
  }
  for (const effort of extractModelEfforts(metadata)) push(effort)
  for (const binding of bindings) {
    const implied = impliedEffortOf(binding)
    if (implied) push(implied)
    for (const descriptor of binding.optionDescriptors) {
      if (
        descriptor.semanticKey === 'reasoning.effort' &&
        descriptor.type === 'select'
      ) {
        for (const opt of descriptor.options) {
          push(typeof opt === 'string' ? opt : opt.value)
        }
      }
    }
  }
  return result
}

function formatServiceTier(tier: string | null): string {
  if (!tier) return 'Standard'
  return tier.charAt(0).toUpperCase() + tier.slice(1)
}

function PricesByProviderSection({
  prices,
  developerProviderKey,
}: {
  prices: readonly AiModelPrice[]
  developerProviderKey: string
}) {
  const directRouteKey = `direct:${developerProviderKey}`

  if (prices.length === 0) {
    return (
      <p className="text-fg-muted text-small">
        No provider pricing recorded for this model.
      </p>
    )
  }

  return (
    <div className="min-w-0">
      {/* Desktop table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Provider / Route</th>
              <th className="py-2 pr-4 font-medium">Tier</th>
              <th className="py-2 pr-4 text-right font-medium">Input / 1M</th>
              <th className="py-2 pr-4 text-right font-medium">Output / 1M</th>
              <th className="py-2 pr-4 text-right font-medium">Cached / 1M</th>
              <th className="py-2 pr-4 text-right font-medium">
                Cache write / 1M
              </th>
              <th className="py-2 text-right font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {prices.map((row) => {
              const isApiEquivalentRoute =
                row.routeKey === directRouteKey && row.serviceTier === null
              const contextNotes = row.pricingRules
                .map((rule) => formatContextTierRule(rule, row.currency))
                .filter((note): note is string => Boolean(note))
              const rowKey = `${row.routeKey}:${row.serviceTier ?? 'standard'}`

              return (
                <tr key={rowKey} className="align-top">
                  <td className="py-2.5 pr-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.providerKey ? (
                        <Link
                          href={`/runs/ai-catalog/providers/${encodeURIComponent(row.providerKey)}`}
                          className="text-fg font-medium underline-offset-4 hover:underline"
                        >
                          {row.providerName ?? row.providerKey}
                        </Link>
                      ) : (
                        <span className="text-fg font-medium">
                          {row.routeName}
                        </span>
                      )}
                      {isApiEquivalentRoute ? (
                        <Badge variant="pill" tone="info">
                          Used for API-equivalent cost
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-fg-muted text-caption mt-0.5">
                      {row.routeName}
                    </p>
                    {contextNotes.length > 0 ? (
                      <ul className="text-fg-muted text-caption mt-1 flex flex-col gap-0.5">
                        {contextNotes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                  <td className="py-2.5 pr-4 text-xs">
                    {row.serviceTier === 'fast' ? (
                      <Badge variant="pill" tone="warning">
                        Fast
                      </Badge>
                    ) : (
                      <span className="text-fg-muted">
                        {formatServiceTier(row.serviceTier)}
                      </span>
                    )}
                  </td>
                  <td className="text-fg py-2.5 pr-4 text-right text-xs tabular-nums">
                    {formatDecimalPrice(row.inputPerMillion, row.currency)}
                  </td>
                  <td className="text-fg py-2.5 pr-4 text-right text-xs tabular-nums">
                    {formatDecimalPrice(row.outputPerMillion, row.currency)}
                  </td>
                  <td className="text-fg-muted py-2.5 pr-4 text-right text-xs tabular-nums">
                    {formatDecimalPrice(
                      row.cachedInputPerMillion,
                      row.currency
                    )}
                  </td>
                  <td className="text-fg-muted py-2.5 pr-4 text-right text-xs tabular-nums">
                    {formatDecimalPrice(row.cacheWritePerMillion, row.currency)}
                  </td>
                  <td className="text-fg-muted py-2.5 text-right text-xs">
                    {row.sourceKey ?? '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Stacked mobile rows (390px) */}
      <ul className="divide-divider flex flex-col divide-y md:hidden">
        {prices.map((row) => {
          const isApiEquivalentRoute =
            row.routeKey === directRouteKey && row.serviceTier === null
          const contextNotes = row.pricingRules
            .map((rule) => formatContextTierRule(rule, row.currency))
            .filter((note): note is string => Boolean(note))
          const rowKey = `${row.routeKey}:${row.serviceTier ?? 'standard'}`

          return (
            <li key={rowKey} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {row.providerKey ? (
                  <Link
                    href={`/runs/ai-catalog/providers/${encodeURIComponent(row.providerKey)}`}
                    className="text-fg text-small font-medium underline-offset-4 hover:underline"
                  >
                    {row.providerName ?? row.providerKey}
                  </Link>
                ) : (
                  <span className="text-fg text-small font-medium">
                    {row.routeName}
                  </span>
                )}
                {row.serviceTier === 'fast' ? (
                  <Badge variant="pill" tone="warning">
                    Fast
                  </Badge>
                ) : null}
                {isApiEquivalentRoute ? (
                  <Badge variant="pill" tone="info">
                    Used for API-equivalent cost
                  </Badge>
                ) : null}
              </div>
              <dl className="text-fg-muted grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt>Input / 1M</dt>
                  <dd className="text-fg">
                    {formatDecimalPrice(row.inputPerMillion, row.currency)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Output / 1M</dt>
                  <dd className="text-fg">
                    {formatDecimalPrice(row.outputPerMillion, row.currency)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Cached / 1M</dt>
                  <dd className="text-fg">
                    {formatDecimalPrice(
                      row.cachedInputPerMillion,
                      row.currency
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Cache write / 1M</dt>
                  <dd className="text-fg">
                    {formatDecimalPrice(row.cacheWritePerMillion, row.currency)}
                  </dd>
                </div>
              </dl>
              {contextNotes.length > 0 ? (
                <ul className="text-fg-muted text-caption flex flex-col gap-0.5">
                  {contextNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function HarnessesSection({ bindings }: { bindings: readonly AiHarnessModel[] }) {
  if (bindings.length === 0) {
    return (
      <p className="text-fg-muted text-small">
        No harness bindings recorded for this model.
      </p>
    )
  }

  return (
    <div className="min-w-0">
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Harness</th>
              <th className="py-2 pr-4 font-medium">Raw identifier</th>
              <th className="py-2 pr-4 font-medium">Route</th>
              <th className="py-2 font-medium">Implied effort</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {bindings.map((binding) => {
              const implied = impliedEffortOf(binding)
              return (
                <tr key={binding.id} className="align-middle">
                  <td className="py-2.5 pr-4 text-xs font-medium">
                    <Link
                      href={`/runs/ai-catalog/harnesses/${encodeURIComponent(binding.harnessKey)}`}
                      className="text-fg underline-offset-4 hover:underline"
                    >
                      {binding.harnessKey}
                    </Link>
                  </td>
                  <td className="text-fg py-2.5 pr-4 font-mono text-xs break-all">
                    {binding.rawModelIdentifier}
                  </td>
                  <td className="text-fg-muted py-2.5 pr-4 text-xs">
                    {binding.routeKey ? (
                      <Link
                        href={`/runs/ai-catalog/routes/${encodeURIComponent(binding.routeKey)}`}
                        className="hover:text-fg underline-offset-4 hover:underline"
                      >
                        {binding.routeKey}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="text-fg py-2.5 text-xs">
                    {implied ? (
                      <Badge variant="outline" tone="neutral">
                        {implied}
                      </Badge>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-divider flex flex-col divide-y md:hidden">
        {bindings.map((binding) => {
          const implied = impliedEffortOf(binding)
          return (
            <li key={binding.id} className="flex flex-col gap-1 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/runs/ai-catalog/harnesses/${encodeURIComponent(binding.harnessKey)}`}
                  className="text-fg font-medium underline-offset-4 hover:underline"
                >
                  {binding.harnessKey}
                </Link>
                {implied ? (
                  <Badge variant="outline" tone="neutral">
                    {implied}
                  </Badge>
                ) : null}
              </div>
              <code className="text-fg-muted font-mono break-all">
                {binding.rawModelIdentifier}
              </code>
              {binding.routeKey ? (
                <span className="text-fg-muted">Route: {binding.routeKey}</span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export async function ModelDetailData({
  orgId,
  modelKey,
}: {
  orgId: string
  modelKey: string
}) {
  const now = nowUnixSeconds()
  const until = new Date(now * 1000).toISOString().slice(0, 10)
  const since = new Date((now - 30 * 86_400) * 1000).toISOString().slice(0, 10)

  const [
    modelResult,
    pricesResult,
    bindingsResult,
    usageResult,
    usageSummaryResult,
  ] = await Promise.all([
    projects.delivery.catalog.model(orgId, modelKey),
    projects.delivery.catalog.modelPrices(orgId, modelKey),
    projects.delivery.catalog.harnessModels(orgId, {
      model: modelKey,
      limit: 100,
    }),
    projects.delivery.catalog.usage(orgId, 'model', modelKey),
    projects.delivery.usage.summary(orgId, {
      since,
      until,
      groupBy: 'model',
    }),
  ])

  if (modelResult.error) {
    if (modelResult.error.code === 'projects/ai-catalog-entry-not-found') {
      const iconKey = resolveModelLogoKey({ model: modelKey })
      const usage = usageResult.error ? null : usageResult.data
      return (
        <div className="flex flex-col gap-6">
          <PageHeader className="mb-0 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {iconKey ? (
                <AiBrandIcon iconKey={iconKey} name={modelKey} size={24} />
              ) : null}
              <h1 className="876-page-title text-fg font-mono break-all">
                {modelKey}
              </h1>
              <Badge variant="pill" tone="neutral">
                Not in catalogue
              </Badge>
            </div>
          </PageHeader>

          <Card>
            <CardContent className="flex flex-col gap-3 text-sm">
              <p className="text-fg">
                This model identifier is not in the AI catalogue yet.
              </p>
              <p className="text-fg-muted text-small">
                Raw identifier:{' '}
                <code className="text-fg font-mono break-all">{modelKey}</code>
              </p>
              <div>
                <Link
                  href="/runs/ai-catalog"
                  className="text-accent-fg text-small font-medium underline-offset-4 hover:underline"
                >
                  Back to AI catalogue
                </Link>
              </div>
            </CardContent>
          </Card>

          {usage ? (
            <section aria-label="Usage in this organization">
              <Card>
                <CardHeader>
                  <CardTitle role="heading" aria-level={2}>
                    Executions using this identifier
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <dl className="grid gap-4 sm:grid-cols-3 tabular-nums">
                    <div className="border-line rounded-control border p-3">
                      <dt className="text-fg-muted text-caption">
                        Executions (30 days)
                      </dt>
                      <dd className="text-fg text-heading mt-1 font-medium">
                        {usage.executions}
                      </dd>
                    </div>
                  </dl>
                  {usage.recentExecutions.length === 0 ? (
                    <p className="text-fg-muted text-small">
                      No executions recorded in the past 30 days.
                    </p>
                  ) : (
                    <ul className="divide-divider border-line divide-y border-y text-xs">
                      {usage.recentExecutions.map((exec) => (
                        <li
                          key={exec.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Link
                              href={`/runs/executions/${encodeURIComponent(exec.id)}`}
                              className="text-accent-fg font-mono font-medium underline-offset-4 hover:underline"
                            >
                              {exec.id}
                            </Link>
                            <Badge variant="dot" tone="neutral">
                              {exec.status}
                            </Badge>
                            {exec.harnessKey ? (
                              <span className="text-fg-muted">
                                {exec.harnessKey}
                              </span>
                            ) : null}
                            {exec.reasoningEffort ? (
                              <span className="text-fg-muted">
                                · {exec.reasoningEffort}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-fg-muted shrink-0 tabular-nums">
                            {formatUtcDate(exec.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </section>
          ) : null}
        </div>
      )
    }

    return (
      <Callout tone="negative" role="alert" label="Model unavailable">
        {modelResult.error.message}
      </Callout>
    )
  }

  const model = modelResult.data
  let familyPath: Array<{ key: string; name: string }> = []
  if (model.familyKey) {
    const familyResult = await projects.delivery.catalog.family(
      orgId,
      model.familyKey
    )
    if (!familyResult.error && familyResult.data.path.length > 0) {
      familyPath = familyResult.data.path
    } else {
      familyPath = [
        { key: model.familyKey, name: model.familyName ?? model.familyKey },
      ]
    }
  }

  const prices = pricesResult.error ? [] : pricesResult.data.data
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data
  const efforts = collectModelEfforts(model.metadata, bindings)
  const modalities = extractModalities(model.capabilities)
  const capabilities = extractCapabilityLabels(
    model.capabilities,
    model.openWeights
  )
  const showNew = isNewModel(model.releasedAt, now)
  const showDeprecated = isDeprecatedModel(model)

  const modelCostGroup = usageSummaryResult.error
    ? null
    : (usageSummaryResult.data.groups.find((group) => group.key === model.key) ??
      null)
  const costBasis: CostBasis = modelCostGroup?.costBasis ?? 'unknown'
  const formattedCost =
    modelCostGroup &&
    modelCostGroup.cost !== null &&
    costBasis !== 'unknown'
      ? formatUsd(modelCostGroup.cost, modelCostGroup.currency ?? 'USD')
      : null
  const formattedCacheHit = modelCostGroup
    ? formatCacheHitRate(modelCostGroup.cacheHitRate)
    : null
  const formattedCacheSavings =
    modelCostGroup && modelCostGroup.cacheSavings !== null
      ? formatUsd(modelCostGroup.cacheSavings, modelCostGroup.currency ?? 'USD')
      : null

  const modelsDevUrl = model.upstreamModelId
    ? `https://models.dev/?q=${encodeURIComponent(model.upstreamModelId)}`
    : model.sourceKey === 'models-dev'
      ? `https://models.dev/?q=${encodeURIComponent(model.key)}`
      : null

  const specFacts: Array<{ label: string; value: string }> = [
    { label: 'Context window', value: formatTokenCount(model.contextWindow) },
    { label: 'Max output', value: formatTokenCount(model.maxOutputTokens) },
    { label: 'Knowledge cutoff', value: model.knowledgeCutoff ?? '—' },
    { label: 'Release date', value: formatUtcDate(model.releasedAt) },
    { label: 'Last updated', value: formatUtcDate(model.lastUpdatedAt) },
    {
      label: 'Open weights',
      value:
        model.openWeights === null || model.openWeights === undefined
          ? '—'
          : model.openWeights
            ? 'Yes'
            : 'No',
    },
    {
      label: 'Input modalities',
      value: modalities.input.length > 0 ? modalities.input.join(', ') : '—',
    },
    {
      label: 'Output modalities',
      value: modalities.output.length > 0 ? modalities.output.join(', ') : '—',
    },
    {
      label: 'Capabilities',
      value: capabilities.length > 0 ? capabilities.join(', ') : '—',
    },
  ]

  const modelLogoKey =
    resolveModelLogoKey({
      model: model.key,
      iconKey: model.iconKey?.trim().startsWith('models/')
        ? model.iconKey
        : null,
    }) ??
    resolveModelLogoKey({
      model: model.name,
      developerLogoKey: model.developerLogoKey,
      iconKey: model.iconKey,
    })

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <PageHeader className="mb-0 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          {modelLogoKey ? (
            <AiBrandIcon
              iconKey={modelLogoKey}
              name={model.name}
              size={24}
            />
          ) : null}
          <h1 className="876-page-title text-fg break-words">{model.name}</h1>
          {model.lifecycle ? (
            <Badge
              variant="pill"
              tone={
                model.lifecycle === 'active'
                  ? 'positive'
                  : model.lifecycle === 'deprecated' ||
                      model.lifecycle === 'retired'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {model.lifecycle}
            </Badge>
          ) : null}
          {showNew ? (
            <Badge variant="pill" tone="info">
              New
            </Badge>
          ) : null}
          {showDeprecated ? (
            <Badge variant="pill" tone="warning">
              Deprecated
            </Badge>
          ) : null}
        </div>

        <div className="text-fg-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {model.developerOrgKey ? (
            <Link
              href={`/runs/ai-catalog/developers/${encodeURIComponent(model.developerOrgKey)}`}
              className="text-fg font-medium underline-offset-4 hover:underline"
            >
              {model.developerName ?? model.developerOrgKey}
            </Link>
          ) : null}
          {model.developerOrgKey && familyPath.length > 0 ? (
            <span aria-hidden="true">·</span>
          ) : null}
          {familyPath.length > 0 ? (
            <nav aria-label="Model family path" className="flex flex-wrap items-center gap-1">
              {familyPath.map((node, index) => (
                <span key={node.key} className="inline-flex items-center gap-1">
                  {index > 0 ? <span aria-hidden="true">›</span> : null}
                  <Link
                    href={`/runs/ai-catalog/families/${encodeURIComponent(node.key)}`}
                    className="hover:text-fg underline-offset-4 hover:underline"
                  >
                    {node.name}
                  </Link>
                </span>
              ))}
            </nav>
          ) : null}
          <span aria-hidden="true">·</span>
          <code className="font-mono">{model.key}</code>
        </div>
      </PageHeader>

      {/* 1. Specifications */}
      <section aria-label="Specifications">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Specifications
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              {specFacts.map((fact) => (
                <div
                  key={fact.label}
                  className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2"
                >
                  <dt className="text-fg-muted text-caption shrink-0">
                    {fact.label}
                  </dt>
                  <dd className="text-fg min-w-0 text-right text-xs font-medium break-words tabular-nums">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </section>

      {/* 2. Effort levels */}
      <section aria-label="Effort levels">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Effort levels
            </CardTitle>
          </CardHeader>
          <CardContent>
            {efforts.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {efforts.map((effort) => (
                  <Badge key={effort} variant="outline" tone="neutral">
                    {effort}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-fg-muted text-small">
                No configurable effort levels recorded.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      {/* 3. Prices by provider */}
      <section aria-label="Prices by provider">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Prices by provider
            </CardTitle>
          </CardHeader>
          <CardContent>
            {pricesResult.error ? (
              <Callout tone="negative" role="alert" label="Prices unavailable">
                {pricesResult.error.message}
              </Callout>
            ) : (
              <PricesByProviderSection
                prices={prices}
                developerProviderKey={model.providerKey}
              />
            )}
          </CardContent>
        </Card>
      </section>

      {/* 4. Harnesses that run it */}
      <section aria-label="Harnesses that run it">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Harnesses that run it
            </CardTitle>
          </CardHeader>
          <CardContent>
            {bindingsResult.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Harness bindings unavailable"
              >
                {bindingsResult.error.message}
              </Callout>
            ) : (
              <HarnessesSection bindings={bindings} />
            )}
          </CardContent>
        </Card>
      </section>

      {/* 5. Usage in this organization */}
      <section aria-label="Usage in this organization">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Usage in this organization
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {usageResult.error ? (
              <Callout tone="negative" role="alert" label="Usage unavailable">
                {usageResult.error.message}
              </Callout>
            ) : (
              <>
                <dl className="grid gap-4 sm:grid-cols-3 tabular-nums">
                  <div className="border-line rounded-control border p-3">
                    <dt className="text-fg-muted text-caption">
                      Executions (30 days)
                    </dt>
                    <dd className="text-fg text-heading mt-1 font-medium">
                      {usageResult.data.executions}
                    </dd>
                  </div>
                  <div className="border-line rounded-control border p-3">
                    <dt className="text-fg-muted text-caption">
                      {formattedCost
                        ? costBasisLabel(costBasis)
                        : 'API-equivalent cost'}
                    </dt>
                    <dd className="text-fg text-heading mt-1 font-medium">
                      {formattedCost ?? 'Unknown'}
                    </dd>
                    {modelCostGroup && modelCostGroup.unpricedObservations > 0 ? (
                      <p className="text-fg-muted text-caption mt-0.5">
                        excludes {modelCostGroup.unpricedObservations} unpriced
                      </p>
                    ) : null}
                  </div>
                  <div className="border-line rounded-control border p-3">
                    <dt className="text-fg-muted text-caption">Cache</dt>
                    <dd className="text-fg text-small mt-1 font-medium">
                      {formattedCacheHit ?? '—'}
                      {formattedCacheSavings
                        ? ` · ${formattedCacheSavings} saved`
                        : ''}
                    </dd>
                  </div>
                </dl>

                {usageResult.data.efforts.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    <h3 className="text-fg text-small font-medium">
                      30-day executions by effort
                    </h3>
                    <dl className="divide-divider border-line divide-y border-y text-xs tabular-nums">
                      {usageResult.data.efforts.map((row) => (
                        <div
                          key={row.effort ?? 'unspecified'}
                          className="flex items-center justify-between py-1.5"
                        >
                          <dt className="text-fg-muted">
                            {row.effort ?? 'Unspecified'}
                          </dt>
                          <dd className="text-fg font-medium">
                            {row.executions}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}

                <div className="flex flex-col gap-2">
                  <h3 className="text-fg text-small font-medium">
                    Latest executions
                  </h3>
                  {usageResult.data.recentExecutions.length === 0 ? (
                    <p className="text-fg-muted text-small">
                      No executions recorded in the past 30 days.
                    </p>
                  ) : (
                    <ul className="divide-divider border-line divide-y border-y text-xs">
                      {usageResult.data.recentExecutions.map((exec) => (
                        <li
                          key={exec.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Link
                              href={`/runs/executions/${encodeURIComponent(exec.id)}`}
                              className="text-accent-fg font-mono font-medium underline-offset-4 hover:underline"
                            >
                              {exec.id}
                            </Link>
                            <Badge variant="dot" tone="neutral">
                              {exec.status}
                            </Badge>
                            {exec.harnessKey ? (
                              <span className="text-fg-muted">
                                {exec.harnessKey}
                              </span>
                            ) : null}
                            {exec.reasoningEffort ? (
                              <span className="text-fg-muted">
                                · {exec.reasoningEffort}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-fg-muted shrink-0 tabular-nums">
                            {formatUtcDate(exec.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </section>

      {/* 6. Aliases and external links */}
      <section aria-label="Aliases and external links">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Aliases and external links
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-xs">
            <div className="flex flex-col gap-1.5">
              <h3 className="text-fg-muted font-medium">Aliases</h3>
              {model.aliases.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {model.aliases.map((alias) => (
                    <code
                      key={alias}
                      className="border-line bg-filled text-fg rounded-control border px-2 py-0.5 font-mono"
                    >
                      {alias}
                    </code>
                  ))}
                </div>
              ) : (
                <p className="text-fg-muted">None recorded.</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <h3 className="text-fg-muted font-medium">External links</h3>
              <div className="flex flex-wrap gap-4">
                {modelsDevUrl ? (
                  <a
                    href={modelsDevUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-fg font-medium underline underline-offset-4"
                  >
                    models.dev
                  </a>
                ) : null}
                {model.documentationUrl ? (
                  <a
                    href={model.documentationUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-fg font-medium underline underline-offset-4"
                  >
                    Documentation
                  </a>
                ) : null}
                {!modelsDevUrl && !model.documentationUrl ? (
                  <span className="text-fg-muted">—</span>
                ) : null}
              </div>
            </div>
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
  const decodedKey = decodeURIComponent(key)
  if (!decodedKey.trim()) notFound()

  return (
    <Page>
      <PageBack href="/runs/ai-catalog" label="AI catalogue" />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ModelDetailData orgId={orgId} modelKey={decodedKey} />
      </Suspense>
    </Page>
  )
}
