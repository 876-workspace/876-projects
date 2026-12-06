import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import type { AiHarnessModel } from '@876/projects/contracts'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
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
import { Badge } from '@/design-system/primitives/badge'

export const metadata: Metadata = { title: 'Catalogue harness' }

function impliedEffortOf(binding: AiHarnessModel): string | null {
  const implied = binding.impliedOptions
  if (!implied || typeof implied !== 'object') return null
  const value =
    implied['reasoning.effort'] ??
    implied['reasoningEffort'] ??
    implied['effort'] ??
    implied['reasoning.thinking-level']
  return value === undefined || value === null ? null : String(value)
}

function HarnessBindingsList({
  bindings,
}: {
  bindings: readonly AiHarnessModel[]
}) {
  if (bindings.length === 0) {
    return (
      <p className="text-fg-muted text-small">
        No model bindings recorded for this harness.
      </p>
    )
  }

  return (
    <div className="min-w-0">
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Model</th>
              <th className="py-2 pr-4 font-medium">Raw identifier</th>
              <th className="py-2 pr-4 font-medium">Implied effort</th>
              <th className="py-2 font-medium">Route</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {bindings.map((binding) => {
              const implied = impliedEffortOf(binding)
              return (
                <tr key={binding.id} className="align-middle">
                  <td className="py-2.5 pr-4 text-xs font-medium">
                    <ModelName
                      modelKey={binding.modelKey}
                      name={binding.displayName ?? binding.modelKey}
                      effort={implied}
                      showEffort={false}
                    />
                  </td>
                  <td className="text-fg py-2.5 pr-4 font-mono text-xs break-all">
                    {binding.rawModelIdentifier}
                  </td>
                  <td className="py-2.5 pr-4 text-xs">
                    {implied ? (
                      <Badge variant="outline" tone="neutral">
                        {implied}
                      </Badge>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </td>
                  <td className="text-fg-muted py-2.5 text-xs">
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
            <li key={binding.id} className="flex flex-col gap-1.5 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ModelName
                  modelKey={binding.modelKey}
                  name={binding.displayName ?? binding.modelKey}
                  showEffort={false}
                  className="font-medium"
                />
                {implied ? (
                  <Badge variant="outline" tone="neutral">
                    {implied}
                  </Badge>
                ) : null}
              </div>
              <code className="text-fg-muted font-mono break-all">
                {binding.rawModelIdentifier}
              </code>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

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

  if (harnessResult.error) {
    return (
      <Callout tone="negative" role="alert" label="Harness unavailable">
        {harnessResult.error.message}
      </Callout>
    )
  }

  const harness = harnessResult.data
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <AiBrandIcon
            iconKey={harness.iconKey}
            name={harness.name}
            size={24}
          />
          <h1 className="876-page-title text-fg">{harness.name}</h1>
          {harness.status ? (
            <Badge
              variant="pill"
              tone={harness.status === 'active' ? 'positive' : 'neutral'}
            >
              {harness.status}
            </Badge>
          ) : null}
        </div>
        <div className="text-fg-muted flex flex-wrap items-center gap-3 text-xs">
          <code className="font-mono">{harness.key}</code>
          {harness.organizationKey ? (
            <Link
              href={`/runs/ai-catalog/developers/${encodeURIComponent(harness.organizationKey)}`}
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              {harness.organizationKey}
            </Link>
          ) : null}
          {harness.documentationUrl ? (
            <a
              href={harness.documentationUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              Documentation
            </a>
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
              { label: 'Key', value: harness.key },
              { label: 'Kind', value: harness.kind ?? '—' },
              {
                label: 'Open source',
                value:
                  harness.openSource === null ||
                  harness.openSource === undefined
                    ? '—'
                    : harness.openSource
                      ? 'Yes'
                      : 'No',
              },
              {
                label: 'Capabilities',
                value:
                  harness.capabilities.length > 0
                    ? harness.capabilities.join(', ')
                    : '—',
              },
              { label: 'Repository', value: harness.repositoryUrl ?? '—' },
              { label: 'Source', value: harness.sourceKey ?? '—' },
            ]}
          />
        </CardContent>
      </Card>

      <section aria-label="Model bindings">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Model bindings
            </CardTitle>
          </CardHeader>
          <CardContent>
            {bindingsResult.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Model bindings unavailable"
              >
                {bindingsResult.error.message}
              </Callout>
            ) : (
              <HarnessBindingsList bindings={bindings} />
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
  const decodedKey = decodeURIComponent(key)
  if (!decodedKey.trim()) notFound()

  return (
    <Page>
      <PageBack href="/runs/ai-catalog/harnesses" label="Harnesses" />
      <Suspense fallback={<Skeleton className="h-52" />}>
        <HarnessDetailData orgId={orgId} harnessKey={decodedKey} />
      </Suspense>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-24" />}>
          <CatalogUsageData
            orgId={orgId}
            kind="harness"
            entryKey={decodedKey}
          />
        </Suspense>
      </div>
    </Page>
  )
}
