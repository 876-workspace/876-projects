import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import {
  AI_CATALOG_SEARCH_CAPABILITIES,
  type AiCatalogSearchCapability,
} from '@876/projects/contracts'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { DeprecationBannerData } from '@/ai/catalog/deprecation-banner-data'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CatalogNav } from './_components/catalog-nav'
import { CatalogSearchBar } from './_components/catalog-search-bar'
import {
  CatalogModelList,
  type DirectPriceSummary,
} from './_components/catalog-model-list'

export const metadata: Metadata = { title: 'AI catalogue' }

const VALID_CAPABILITIES = new Set<string>(AI_CATALOG_SEARCH_CAPABILITIES)

function parseCapabilities(
  raw: string | string[] | undefined
): AiCatalogSearchCapability[] {
  if (!raw) return []
  const values = Array.isArray(raw) ? raw : [raw]
  const unique = new Set<AiCatalogSearchCapability>()
  for (const value of values) {
    if (VALID_CAPABILITIES.has(value)) {
      unique.add(value as AiCatalogSearchCapability)
    }
  }
  return [...unique]
}

function buildCatalogHref(params: {
  q?: string
  capabilities?: readonly AiCatalogSearchCapability[]
  cursor?: string | null
}): string {
  const sp = new URLSearchParams()
  if (params.q?.trim()) sp.set('q', params.q.trim())
  for (const cap of params.capabilities ?? []) sp.append('capability', cap)
  if (params.cursor) sp.set('cursor', params.cursor)
  const qs = sp.toString()
  return qs ? `/runs/ai-catalog?${qs}` : '/runs/ai-catalog'
}

async function DevelopersStrip({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.developers(orgId)
  if (result.error) {
    return (
      <Callout tone="negative" role="alert" label="Developers unavailable">
        {result.error.message}
      </Callout>
    )
  }
  const developers = result.data.data
  if (developers.length === 0) return null

  return (
    <section aria-label="Developers" className="mb-5 flex flex-col gap-2.5">
      <h2 className="text-fg text-small font-medium">Developers</h2>
      <div className="flex flex-wrap gap-2">
        {developers.slice(0, 16).map((developer) => (
          <Link
            key={developer.key}
            href={`/runs/ai-catalog/developers/${encodeURIComponent(developer.key)}`}
            className="border-line bg-raised hover:bg-hover rounded-control inline-flex items-center gap-2 border px-3 py-1.5 text-xs transition-colors"
          >
            <AiBrandIcon
              iconKey={developer.logoKey}
              name={developer.name}
              size={16}
            />
            <span className="text-fg font-medium">{developer.name}</span>
            <span className="text-fg-muted tabular-nums">
              {developer.modelCount}
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

async function CatalogModelsResults({
  orgId,
  q,
  capabilities,
  cursor,
}: {
  orgId: string
  q: string
  capabilities: readonly AiCatalogSearchCapability[]
  cursor: string | undefined
}) {
  const searchResult = await projects.delivery.catalog.search(orgId, {
    q: q || undefined,
    capabilities: capabilities.length > 0 ? [...capabilities] : undefined,
    limit: 20,
    startingAfter: cursor,
  })
  if (searchResult.error) {
    return (
      <Callout tone="negative" role="alert" label="Models unavailable">
        {searchResult.error.message}
      </Callout>
    )
  }

  const items = searchResult.data.data
  const pricesResult = await projects.delivery.catalog.modelPricesBatch(
    orgId,
    items.map((item) => item.model.key)
  )
  const priceEntries = items.map((item) => {
    const rows = pricesResult.error
      ? undefined
      : pricesResult.data.prices[item.model.key]
    if (!rows) return [item.model.key, null] as const
    const directKey = `direct:${item.model.providerKey}`
    const direct =
      rows.find(
        (row) => row.routeKey === directKey && row.serviceTier === null
      ) ??
      rows.find((row) => row.routeKey === directKey) ??
      null
    const summary: DirectPriceSummary | null = direct
      ? {
          inputPerMillion: direct.inputPerMillion,
          outputPerMillion: direct.outputPerMillion,
          currency: direct.currency,
        }
      : null
    return [item.model.key, summary] as const
  })
  const pricesByModelKey = Object.fromEntries(priceEntries)

  return (
    <div className="flex flex-col gap-4">
      {searchResult.data.effort ? (
        <p className="text-fg-muted text-caption">
          Matched effort: <span className="text-fg font-medium">{searchResult.data.effort}</span>
        </p>
      ) : null}

      <CatalogModelList
        items={items}
        pricesByModelKey={pricesByModelKey}
        emptyLabel="No matching models in the catalogue."
      />

      {cursor || (searchResult.data.has_more && searchResult.data.next_cursor) ? (
        <nav
          aria-label="Catalogue pagination"
          className="border-line flex items-center gap-4 border-t pt-3 text-xs"
        >
          {cursor ? (
            <Link
              href={buildCatalogHref({ q, capabilities })}
              className="text-accent-fg font-medium underline-offset-4 hover:underline"
            >
              First page
            </Link>
          ) : null}
          {searchResult.data.has_more && searchResult.data.next_cursor ? (
            <Link
              href={buildCatalogHref({
                q,
                capabilities,
                cursor: searchResult.data.next_cursor,
              })}
              className="text-accent-fg font-medium underline-offset-4 hover:underline"
            >
              Next page
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  )
}

export default async function AiCatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()
  const canReview = canAccess(access, 'delivery.manage')
  const canAdmin = canAccess(access, 'projects.platform.manage')
  const unresolvedCount = canReview
    ? await projects.delivery.catalog
        .observations(orgId, { status: 'unresolved', limit: 200 })
        .then((res) => (res.error ? undefined : res.data.data.length))
        .catch(() => undefined)
    : undefined
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q : ''
  const capabilities = parseCapabilities(params.capability)
  const cursor =
    typeof params.cursor === 'string' && params.cursor.trim()
      ? params.cursor.trim()
      : undefined

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <PageTitle>AI catalogue</PageTitle>
      </PageHeader>

      <CatalogNav
        active="models"
        unresolvedCount={unresolvedCount}
        canReview={canReview}
        canAdmin={canAdmin}
      />

      <Suspense fallback={null}>
        <DeprecationBannerData orgId={orgId} className="mb-5" />
      </Suspense>

      <Suspense fallback={<Skeleton className="mb-5 h-12" />}>
        <DevelopersStrip orgId={orgId} />
      </Suspense>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <CatalogSearchBar
            initialQuery={q}
            initialCapabilities={capabilities}
          />
          <Suspense fallback={<Skeleton className="h-48" />}>
            <CatalogModelsResults
              orgId={orgId}
              q={q}
              capabilities={capabilities}
              cursor={cursor}
            />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
