import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  UrlSearchControl,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import {
  CatalogHarnessesData,
  CatalogModelsData,
  CatalogOrganizationsData,
  CatalogProvidersData,
  CatalogRoutesData,
  CatalogReviewData,
} from './_components/catalog-lists.js'
import { Card, CardContent } from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Skeleton } from '@/design-system/data/skeleton'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page, PageBack } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'AI Runtime Catalogue' }

const TABS = [
  { key: 'models', label: 'Models' },
  { key: 'harnesses', label: 'Harnesses' },
  { key: 'providers', label: 'Providers' },
  { key: 'routes', label: 'Routes' },
  { key: 'organizations', label: 'Organizations' },
  { key: 'review', label: 'Needs Review' },
] as const

type CatalogTab = (typeof TABS)[number]['key']

function parseTab(value: string | undefined): CatalogTab {
  return TABS.some((tab) => tab.key === value)
    ? (value as CatalogTab)
    : 'models'
}

const MODEL_FILTER_FIELDS: readonly UrlFilterField[] = [
  { kind: 'text', paramKey: 'provider', label: 'Provider', placeholder: 'Any' },
  {
    kind: 'text',
    paramKey: 'organization',
    label: 'Developer',
    placeholder: 'Any',
  },
  { kind: 'text', paramKey: 'family', label: 'Family', placeholder: 'Any' },
  {
    kind: 'text',
    paramKey: 'lifecycle',
    label: 'Lifecycle',
    placeholder: 'Any',
  },
  {
    kind: 'select',
    paramKey: 'reasoning',
    label: 'Reasoning',
    options: [
      { value: '', label: 'Any' },
      { value: 'true', label: 'Supported' },
      { value: 'false', label: 'Not reported as supported' },
    ],
  },
]

const HARNESS_FILTER_FIELDS: readonly UrlFilterField[] = [
  {
    kind: 'text',
    paramKey: 'organization',
    label: 'Organization',
    placeholder: 'Any',
  },
  { kind: 'text', paramKey: 'kind', label: 'Kind', placeholder: 'Any' },
  { kind: 'text', paramKey: 'status', label: 'Status', placeholder: 'Any' },
  {
    kind: 'text',
    paramKey: 'capability',
    label: 'Capability',
    placeholder: 'Any',
  },
]

export default async function AiCatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const params = await searchParams
  const tab = parseTab(params.tab)
  const query = {
    limit: 100,
    q: params.q || undefined,
    provider: params.provider || undefined,
    organization: params.organization || undefined,
    family: params.family || undefined,
    lifecycle: params.lifecycle || undefined,
    kind: params.kind || undefined,
    status: params.status || undefined,
    capability: params.capability || undefined,
    supportsReasoning: params.reasoning
      ? params.reasoning === 'true'
      : undefined,
    startingAfter: params.startingAfter || undefined,
  }
  const search = new URLSearchParams(
    Object.entries(params).filter(
      (entry): entry is [string, string] => entry[1] !== undefined
    )
  ).toString()

  const activeFields =
    tab === 'models'
      ? MODEL_FILTER_FIELDS
      : tab === 'harnesses'
        ? HARNESS_FILTER_FIELDS
        : []

  const { chips, clearHref } = buildActiveFilterChips(
    '/runs/ai-catalog',
    params,
    activeFields
  )

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <ResourceToolbar
        titleView={
          <ViewHeading
            label="AI Runtime Catalogue"
            paramKey="tab"
            basePath="/runs/ai-catalog"
            defaultValue="models"
            value={tab}
            views={TABS.map((entry) => ({
              value: entry.key,
              label: entry.label,
              href:
                entry.key === 'models'
                  ? '/runs/ai-catalog'
                  : `/runs/ai-catalog?tab=${entry.key}`,
            }))}
          />
        }
        search={
          <UrlSearchControl
            basePath="/runs/ai-catalog"
            initialValue={params.q ?? ''}
            placeholder="Search catalogue"
          />
        }
        controls={
          activeFields.length > 0 ? (
            <UrlFilterMenu
              basePath="/runs/ai-catalog"
              fields={activeFields}
              values={params}
            />
          ) : undefined
        }
        filters={
          chips.length > 0 ? (
            <ActiveFilterChips chips={chips} clearHref={clearHref} />
          ) : undefined
        }
      />

      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-24" />}>
            {tab === 'models' ? (
              <CatalogModelsData orgId={orgId} query={query} search={search} />
            ) : tab === 'harnesses' ? (
              <CatalogHarnessesData
                orgId={orgId}
                query={query}
                search={search}
              />
            ) : tab === 'providers' ? (
              <CatalogProvidersData
                orgId={orgId}
                query={query}
                search={search}
              />
            ) : tab === 'routes' ? (
              <CatalogRoutesData orgId={orgId} query={query} search={search} />
            ) : tab === 'review' ? (
              <CatalogReviewData orgId={orgId} query={query} search={search} />
            ) : (
              <CatalogOrganizationsData
                orgId={orgId}
                query={query}
                search={search}
              />
            )}
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
