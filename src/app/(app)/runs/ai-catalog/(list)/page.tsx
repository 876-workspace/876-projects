import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { DeprecationBannerData } from '@/ai/catalog/deprecation-banner-data'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack } from '@/design-system/layout/page'
import { AiModelsList } from '@/features/lists/ai-models-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

import { CatalogNav } from '../_components/catalog-nav'

export const metadata: Metadata = { title: 'AI catalogue' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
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
    <section aria-label="Developers" className="flex flex-col gap-2.5">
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

export default async function AiCatalogPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()
  const canReview = canAccess(access, 'delivery.manage')
  const [served, unresolvedCount] = await Promise.all([
    searchParams.then((search) => serveListRows('projects.ai-models', search)),
    canReview
      ? projects.delivery.catalog
          .observations(orgId, { status: 'unresolved', limit: 200 })
          .then((result) => result.data?.data.length)
          .catch(() => undefined)
      : undefined,
  ])
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <PageBack href="/runs" label="Runs" />
      <CatalogNav
        active="models"
        unresolvedCount={unresolvedCount}
        canReview={canReview}
        canAdmin={canAccess(access, 'projects.platform.manage')}
      />
      <Suspense fallback={null}>
        <DeprecationBannerData orgId={orgId} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-12" />}>
        <DevelopersStrip orgId={orgId} />
      </Suspense>
      <AiModelsList served={served} />
    </Page>
  )
}
