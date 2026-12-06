import type { Metadata } from 'next'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import type { AiCatalogSearchResult } from '@876/projects/contracts'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CatalogNav } from '../_components/catalog-nav'
import { CatalogSyncStatus } from '../_components/catalog-sync-status'
import {
  ObservationInbox,
  type ObservationInboxItem,
} from './_components/observation-inbox'

export const metadata: Metadata = { title: 'Catalogue review' }

const VALID_STATUSES = new Set(['unresolved', 'resolved', 'rejected'])

function parseStatus(
  raw: string | string[] | undefined
): 'unresolved' | 'resolved' | 'rejected' {
  const value = typeof raw === 'string' ? raw.trim() : ''
  return VALID_STATUSES.has(value)
    ? (value as 'unresolved' | 'resolved' | 'rejected')
    : 'unresolved'
}

export default async function AiCatalogReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.manage',
  })
  const { orgId } = await requireProjectsContext()
  const params = await searchParams
  const status = parseStatus(params.status)
  const harness =
    typeof params.harness === 'string' ? params.harness.trim() : ''

  const [observationsRes, unresolvedRes, harnessesRes, syncStatusRes] =
    await Promise.all([
      projects.delivery.catalog.observations(orgId, {
        status,
        harness: harness || undefined,
        limit: 50,
      }),
      projects.delivery.catalog.observations(orgId, {
        status: 'unresolved',
        limit: 200,
      }),
      projects.delivery.catalog.harnesses(orgId, { limit: 200 }),
      projects.delivery.catalog.syncStatus(orgId),
    ])

  const observations = observationsRes.error ? [] : observationsRes.data.data
  const unresolvedCount = unresolvedRes.error
    ? undefined
    : unresolvedRes.data.data.length
  const harnesses = harnessesRes.error ? [] : harnessesRes.data.data

  const items: ObservationInboxItem[] = await Promise.all(
    observations.map(async (observation) => {
      if (
        observation.resolutionStatus !== 'unresolved' &&
        observation.resolutionStatus !== 'pending'
      ) {
        return { observation, suggestions: [] }
      }
      const query = (
        observation.normalizedIdentifier ?? observation.rawModelIdentifier
      ).trim()
      if (!query) return { observation, suggestions: [] }
      const searchRes = await projects.delivery.catalog.search(orgId, {
        q: query,
        limit: 3,
      })
      const suggestions: readonly AiCatalogSearchResult[] = searchRes.error
        ? []
        : searchRes.data.data.slice(0, 3)
      return { observation, suggestions }
    })
  )

  return (
    <Page>
      <PageBack href="/runs/ai-catalog" label="AI catalogue" />
      <PageHeader>
        <PageTitle>Catalogue review</PageTitle>
        <PageDescription>
          Match unknown model identifiers from this organization and inspect
          upstream sync status.
        </PageDescription>
      </PageHeader>

      <CatalogNav
        active="review"
        unresolvedCount={unresolvedCount}
        canReview
        canAdmin={canAccess(access, 'projects.platform.manage')}
      />

      <div className="flex flex-col gap-8">
        {observationsRes.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Observations unavailable"
          >
            {observationsRes.error.message}
          </Callout>
        ) : (
          <ObservationInbox
            items={items}
            harnesses={harnesses}
            activeStatus={status}
            activeHarness={harness}
          />
        )}

        {syncStatusRes.error ? (
          <Callout tone="negative" role="alert" label="Sync status unavailable">
            {syncStatusRes.error.message}
          </Callout>
        ) : (
          <CatalogSyncStatus
            sources={syncStatusRes.data.sources}
            runs={syncStatusRes.data.runs}
            nowSeconds={nowUnixSeconds()}
          />
        )}
      </div>
    </Page>
  )
}
